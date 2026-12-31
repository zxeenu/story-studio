// Installs everything the studio needs. Safe to run as often as you like: finished
// steps are skipped, and your .env, story edits and media are never changed. New or
// changed files in stories/ are added to the database.
//   npm run setup -- --force         reinstall from scratch and empty the job queue
//   npm run setup -- --force --yes   the same, without asking first
// Only Node built-ins here, because this runs before npm install.
import { spawn, spawnSync } from "node:child_process";
import { constants, copyFileSync, existsSync, mkdirSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { homedir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { makeSounds } from "./sounds.mjs";

const root = path.resolve(import.meta.dirname, "..");
const tts = path.join(root, "services/tts");
const localUv = path.join(homedir(), ".local/bin/uv");
// npm keeps "--force" for itself when the "--" is left out, but passes it on this way.
const force = process.argv.includes("--force") || process.env.npm_config_force === "true";
const yes = process.argv.includes("--yes") || process.env.npm_config_yes === "true";
const works = (file, ...args) => spawnSync(file, args, { stdio: "ignore" }).status === 0;
const findUv = () => (works("uv", "--version") ? "uv" : works(localUv, "--version") ? localUv : null);

/** Run a command quietly; show its output only if it fails. */
function run(file, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"], ...options });
    let output = "";
    let stdout = "";
    child.stdout.on("data", (d) => {
      output += d;
      stdout += d;
    });
    child.stderr.on("data", (d) => {
      output += d;
    });
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(stdout.trim())
        : reject(
            new Error(`${path.basename(file)} ${args.join(" ")}\n${output.trim().split("\n").slice(-25).join("\n")}`),
          ),
    );
  });
}

const failures = [];
async function step(name, work) {
  const began = Date.now();
  // Long downloads would otherwise look stuck.
  const timer = setInterval(
    () => console.log(`  …  ${name}, still going after ${Math.round((Date.now() - began) / 1000)}s`),
    30_000,
  );
  try {
    const note = await work();
    console.log(`  ok  ${name}${note ? `: ${note}` : ""}`);
    return true;
  } catch (e) {
    failures.push(name);
    console.error(`FAIL  ${name}\n${e.message}\n`);
    return false;
  } finally {
    clearInterval(timer);
  }
}

console.log("Checking this computer");
const [major, minor] = process.versions.node.split(".").map(Number);
const missing = [];
if (major < 22 || (major === 22 && minor < 12))
  missing.push(`Node 22.12 or newer (this is ${process.versions.node}). Run: nvm install`);
if (!works("ffmpeg", "-version") || !works("ffprobe", "-version"))
  missing.push(
    `ffmpeg. ${process.platform === "darwin" ? "Run: brew install ffmpeg" : "On Ubuntu or Debian: sudo apt install ffmpeg"}`,
  );
if (!works("docker", "compose", "version"))
  missing.push("Docker with Compose. See https://docs.docker.com/engine/install");
else if (!works("docker", "info"))
  missing.push("a running Docker that you're allowed to use. Start Docker, then try again");
if (missing.length) {
  console.error(`\nThese are needed first:\n${missing.map((m) => `  - ${m}`).join("\n")}`);
  process.exit(1);
}
console.log("  ok  Node, ffmpeg and Docker");

if (force) await reset();

/** Remove everything setup can put back. Nothing the user made is touched. */
async function reset() {
  const inUse = (port) =>
    new Promise((resolve) => {
      const socket = connect(port, "127.0.0.1");
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => resolve(false));
    });
  if ((await inUse(Number(process.env.STUDIO_PORT ?? 4400))) || (await inUse(8123))) {
    console.error("\nThe studio is running. Stop it with Ctrl+C first, then run this again.");
    process.exit(1);
  }
  console.log(`
Starting over removes:
  - installed packages, the Python environment and the rendering browser (installed again now)
  - every job in the queue, including videos that aren't finished
It keeps .env, the database with your stories, clips, music, finished videos, saved speech and the story writer.`);
  if (!yes) {
    if (!process.stdin.isTTY) {
      console.error("\nAdd --yes to go ahead without being asked: npm run setup -- --force --yes");
      process.exit(1);
    }
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await prompt.question("\nStart over? (y/N) ");
    prompt.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Nothing was changed.");
      process.exit(0);
    }
  }
  const cleared = await step("Clear the old installation", async () => {
    await run("docker", ["compose", "down", "--volumes"]);
    for (const d of ["node_modules", "services/tts/.venv", "apps/studio/dist", "out/.runs"])
      rmSync(path.join(root, d), { recursive: true, force: true });
  });
  if (!cleared) process.exit(1);
}

console.log("Setting up the project");
await step("Folders", () => {
  for (const d of ["assets/clips", "assets/music", "assets/sfx", "stories", "out"])
    mkdirSync(path.join(root, d), { recursive: true });
});
await step("Settings", () => {
  try {
    // COPYFILE_EXCL refuses to touch an existing file.
    copyFileSync(path.join(root, ".env.example"), path.join(root, ".env"), constants.COPYFILE_EXCL);
    return "created .env. Add your ElevenLabs key to it if you want those voices";
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    return "kept your .env as it is. .env.example lists every setting";
  }
});
await step("Placeholder music", async () => {
  const file = path.join(root, "assets/music/placeholder-drone.m4a");
  if (existsSync(file)) return "already there";
  const tone =
    "0.22*sin(2*PI*55*t)*(0.7+0.3*sin(2*PI*t/8))+0.14*sin(2*PI*82.5*t)*(0.6+0.4*sin(2*PI*t/16))+0.10*sin(2*PI*110.3*t)+0.07*sin(2*PI*130.8*t)*(0.5+0.5*sin(2*PI*t/32))";
  await run("ffmpeg", [
    "-n",
    "-v",
    "error",
    "-f",
    "lavfi",
    "-i",
    `aevalsrc='${tone}':s=48000:d=32`,
    "-af",
    "aecho=0.8:0.7:400|900:0.3|0.2,loudnorm=I=-16:TP=-2",
    "-ar",
    "48000",
    "-ac",
    "2",
    file,
  ]);
  return "created";
});

await step("Sound effects", () => {
  const made = makeSounds(path.join(root, "assets/sfx"));
  return made ? `made ${made}` : "already there";
});

console.log("Installing. The first time downloads about 1 GB; after that it takes seconds");
await Promise.all([
  (async () => {
    if (await step("Web and video packages", () => run("npm", ["install", "--no-audit", "--no-fund"]).then(() => "")))
      await step("Browser for rendering", () => run("npx", ["remotion", "browser", "ensure"]).then(() => ""));
  })(),
  (async () => {
    const ready = await step("Speech packages", async () => {
      let uv = findUv();
      if (!uv) {
        await run("sh", ["-c", "curl -LsSf https://astral.sh/uv/install.sh | UV_NO_MODIFY_PATH=1 sh"]);
        uv = findUv();
        if (!uv) throw new Error("uv was installed but can't be found. See https://docs.astral.sh/uv");
      }
      await run(uv, ["sync", "--locked"], { cwd: tts });
    });
    if (ready)
      await step("Speech model and voices", () =>
        run(path.join(tts, ".venv/bin/python"), ["download.py"], { cwd: tts }),
      );
  })(),
  step("Job queue (Redis)", () => run("docker", ["compose", "up", "-d", "--wait"]).then(() => "")),
]);

if (!failures.length && (await step("Database", () => run("npm", ["run", "-s", "db:prepare"]))))
  await step("Stories", async () => {
    const lines = (await run("npm", ["run", "-s", "vd", "--", "ingest"])).split("\n");
    const changed = lines.filter((l) => !l.includes("  already there"));
    return changed.length ? changed.join("\n      ") : "nothing new in stories/";
  });

// Only when .env turns it on. This command reads that by itself, and shows how its long downloads are going.
if (!failures.includes("Web and video packages")) {
  const writer = await new Promise((resolve) =>
    spawn("npm", ["run", "-s", "writer:prepare"], { cwd: root, stdio: ["ignore", "inherit", "inherit"] })
      .on("error", () => resolve(1))
      .on("close", resolve),
  );
  if (writer !== 0) failures.push("Story writer");
}

if (failures.length) {
  console.error(
    `\nNot finished: ${failures.join(", ")}. Fix the messages above and run npm run setup again; it picks up where it left off.`,
  );
  process.exit(1);
}
console.log("\nEverything is ready. Start it with: npm run dev");
