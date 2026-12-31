/** Downloads what the story writer needs into services/writer. What's already there is kept. */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, createWriteStream, existsSync } from "node:fs";
import { mkdir, readFile, rename, rm, statfs, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import * as zlib from "node:zlib";
import { PermanentError } from "@vd/core";
import { ollamaEnv, ownOllama, pullModel, writerModel, writerModels, writerOn, WRITER_DIR } from "./writer";

export type Release = { version: string; url: string; sha256: string };
const VERSION = "0.40.26";
const SHA256: Record<string, string> = {
  x64: "af4d3fd9162092b20626fcf1c28903d45fffe4b32a58a10343121467122a802d",
  arm64: "9be76f2e6c315b9d60b4a4bdcf6620e91bb742ab238f0daffb71a4c8e110aaaa",
};
function release(): Release {
  const sha256 = process.platform === "linux" ? SHA256[process.arch] : undefined;
  if (!sha256)
    throw new PermanentError(
      "Setup can only download the story writer on Linux. Turn off STORY_WRITER in .env, and use the Prompt page with any AI chat.",
    );
  return {
    version: VERSION,
    sha256,
    url: `https://github.com/ollama/ollama/releases/download/v${VERSION}/ollama-linux-${process.arch === "arm64" ? "arm64" : "amd64"}.tar.zst`,
  };
}

/** Says how far a download is, every 5%. */
export function progress(what: string, say: (line: string) => void = console.log) {
  let shown = 0;
  let size = 0;
  return (done: number, total: number) => {
    // A model comes as a few files, and the small ones are listed first. They say nothing about the whole.
    if (total < 500e6) return;
    const step = Math.floor((done / total) * 20);
    if (total !== size) [size, shown] = [total, Math.min(shown, step - 1)];
    if (step <= shown) return;
    shown = step;
    say(`  …  ${what}: ${step * 5}% of ${(total / 1e9).toFixed(1)} GB`);
  };
}

async function installOllama({ version, url, sha256 }: Release) {
  const mark = path.join(WRITER_DIR, "ollama/VERSION");
  if (existsSync(ownOllama) && (await readFile(mark, "utf8").catch(() => "")) === version) return false;
  const file = path.join(WRITER_DIR, "ollama.download");
  const fresh = path.join(WRITER_DIR, "ollama.new");
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`Couldn't download Ollama: ${new URL(url).host} answered ${res.status}.`);
    const total = Number(res.headers.get("content-length"));
    const report = progress("Ollama, which runs the model");
    const hash = createHash("sha256");
    let done = 0;
    const count = new Transform({
      transform(chunk, _, next) {
        hash.update(chunk);
        done += chunk.length;
        if (total) report(done, total);
        next(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body as ReadableStream), count, createWriteStream(file));
    if (hash.digest("hex") !== sha256)
      throw new Error("The Ollama download doesn't match its published checksum, so it wasn't used. Try again later.");
    await rm(fresh, { recursive: true, force: true });
    await mkdir(fresh, { recursive: true });
    const tar = spawn("tar", ["-x", "-C", fresh], { stdio: ["pipe", "ignore", "inherit"] });
    const unpacked = new Promise<void>((resolve, reject) => {
      tar.on("error", reject);
      tar.on("close", (code) => (code === 0 ? resolve() : reject(new Error("Couldn't unpack Ollama."))));
    });
    await Promise.all([pipeline(createReadStream(file), zlib.createZstdDecompress(), tar.stdin), unpacked]);
    if (!existsSync(path.join(fresh, "bin/ollama")))
      throw new Error("The Ollama download doesn't contain what was expected.");
    await writeFile(path.join(fresh, "VERSION"), version);
    await rm(path.join(WRITER_DIR, "ollama"), { recursive: true, force: true });
    await rename(fresh, path.join(WRITER_DIR, "ollama"));
    return true;
  } finally {
    await rm(file, { force: true });
    await rm(fresh, { recursive: true, force: true });
  }
}

/** Ollama has to be running to download a model. */
async function withOllama<T>(work: () => Promise<T>): Promise<T> {
  if (await writerModels()) return work();
  const child = spawn(ownOllama, ["serve"], { env: ollamaEnv(), stdio: "ignore" });
  const ended = new Promise<never>((_, reject) => {
    child.on("error", reject);
    child.on("close", () => reject(new Error("Ollama stopped before it was ready.")));
  });
  ended.catch(() => {});
  const closed = new Promise<void>((resolve) => child.on("close", () => resolve()));
  const ready = async () => {
    for (let i = 0; i < 120; i++) {
      if (await writerModels()) return;
      await new Promise((r) => setTimeout(r, 500));
    }
    throw new Error("Ollama didn't start within a minute.");
  };
  try {
    await Promise.race([ready(), ended]);
    return await Promise.race([work(), ended]);
  } finally {
    child.kill();
    await closed;
  }
}

/** Returns what happened, for setup to show. */
export async function prepareWriter(from?: Release): Promise<string> {
  if (!writerOn())
    return "off. To have stories written on this computer, put STORY_WRITER=on in .env and run npm run setup again";
  const model = writerModel();
  if (typeof zlib.createZstdDecompress !== "function")
    throw new PermanentError("The story writer needs Node 22.15 or newer. Run: nvm install");
  await mkdir(WRITER_DIR, { recursive: true });
  const { bavail, bsize } = await statfs(WRITER_DIR);
  const room = (gb: number) => {
    if ((bavail * bsize) / 1e9 < gb)
      throw new PermanentError(
        `The story writer needs about ${gb} GB of free space, and there are ${Math.floor((bavail * bsize) / 1e9)} GB.`,
      );
  };
  if (!existsSync(ownOllama)) room(26);
  const installed = await installOllama(from ?? release());
  const pulled = await withOllama(async () => {
    if ((await writerModels())?.includes(model)) return false;
    room(22);
    await pullModel(model, progress(model));
    if (!(await writerModels())?.includes(model))
      throw new Error(`${model} was downloaded but isn't listed. Run npm run setup again.`);
    return true;
  });
  return installed || pulled
    ? `ready, with ${model}. Restart the studio if it's running`
    : `already there, with ${model}`;
}
