/** npm run pictures:setup: downloads what illustrated stories need into services/images. What's there is kept. */
import { spawnSync } from "node:child_process";
import { existsSync, statfsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { IMAGES_DIR, picturesReady } from "./pictures";

const works = (file: string, ...args: string[]) => spawnSync(file, args, { stdio: "ignore" }).status === 0;
function run(file: string, args: string[]) {
  if (spawnSync(file, args, { cwd: IMAGES_DIR, stdio: "inherit" }).status !== 0)
    throw new Error("That didn't finish. Run npm run pictures:setup again; it picks up where it left off.");
}

try {
  const card = spawnSync("nvidia-smi", ["--query-gpu=memory.total", "--format=csv,noheader,nounits"], {
    encoding: "utf8",
  });
  const memory = Math.max(
    0,
    ...String(card.stdout ?? "")
      .split("\n")
      .map(Number)
      .filter(Number.isFinite),
  );
  if (memory < 11_000) throw new Error("Drawing pictures needs an NVIDIA graphics card with at least 12 GB of memory.");
  const { bavail, bsize } = statfsSync(IMAGES_DIR);
  if (!picturesReady() && (bavail * bsize) / 1e9 < 25)
    throw new Error("Drawing pictures needs about 25 GB of free space.");
  const local = path.join(homedir(), ".local/bin/uv");
  const uv = works("uv", "--version") ? "uv" : existsSync(local) ? local : null;
  if (!uv) throw new Error("Run npm run setup first.");
  console.log("Installing. The first time downloads about 20 GB; after that it takes seconds.");
  run(uv, ["sync", "--locked"]);
  run(path.join(IMAGES_DIR, ".venv/bin/python"), ["download.py"]);
  console.log("Ready. Choose Illustrated as a story's background in the studio.");
} catch (e) {
  console.error((e as Error).message);
  process.exitCode = 1;
}
