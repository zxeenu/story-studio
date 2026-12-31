// Starts everything the studio needs and keeps it running. Ctrl+C stops it all.
//   npm run dev    changes to the code show up as you save
//   npm start      builds the page once and serves that
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { connect } from "node:net";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const dev = process.argv.includes("--dev");
const port = Number(process.env.STUDIO_PORT ?? 4400);
const apiPort = dev ? port + 1 : port;

if (
  !["node_modules/tsx", "node_modules/vite", "services/tts/.venv/bin/uvicorn"].every((f) =>
    existsSync(path.join(root, f)),
  )
) {
  console.error("The project isn't set up yet. Run: npm run setup");
  process.exit(1);
}
const inUse = (p) =>
  new Promise((resolve) => {
    const socket = connect(p, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
const taken = [];
for (const p of new Set([port, apiPort, 8123])) if (await inUse(p)) taken.push(p);
if (taken.length) {
  console.error(`Port ${taken.join(" and ")} already in use. The studio may be running in another terminal.`);
  process.exit(1);
}

const node = [process.execPath, ...(dev ? ["--watch", "--watch-preserve-output"] : []), "--import", "tsx"];
const services = [
  {
    name: "speech",
    cwd: "services/tts",
    command: [".venv/bin/uvicorn", "server:app", "--port", "8123", "--log-level", "warning"],
  },
  { name: "worker", command: [...node, "apps/cli/src/index.ts", "work"] },
  { name: "studio", command: [...node, "apps/studio/src/server.ts"], env: { STUDIO_PORT: String(apiPort) } },
  // Ends by itself, with code 0, unless STORY_WRITER is on in .env.
  {
    name: "writer",
    optional: true,
    command: [process.execPath, "--import", "tsx", "packages/pipeline/src/writer-serve.ts"],
  },
  ...(dev
    ? [
        {
          name: "page",
          command: [
            process.execPath,
            "node_modules/vite/bin/vite.js",
            "apps/studio",
            "--port",
            String(port),
            "--strictPort",
            "--logLevel",
            "warn",
          ],
          env: { STUDIO_API_PORT: String(apiPort) },
        },
      ]
    : []),
];

const before = [
  ["Redis", "docker compose up -d --wait"],
  ["the database", "npm run -s db:prepare"],
  ...(dev ? [] : [["the web page", "npx vite build apps/studio --logLevel warn"]]),
];
for (const [what, command] of before) {
  const { status } = spawnSync(command, {
    cwd: root,
    shell: true,
    stdio: ["ignore", what === "the database" ? "inherit" : "ignore", "inherit"],
  });
  if (status) {
    console.error(`Couldn't start ${what}. The command was: ${command}`);
    process.exit(1);
  }
}

let stopping = false;
const running = new Map();
function start(service) {
  const began = Date.now();
  const [file, ...args] = service.command;
  // Own process group, so Ctrl+C reaches services through stop() alone, once.
  const child = spawn(file, args, {
    cwd: path.join(root, service.cwd ?? "."),
    env: { ...process.env, ...service.env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  running.set(service.name, child);
  for (const stream of [child.stdout, child.stderr]) {
    stream.on("data", (d) =>
      String(d)
        .trimEnd()
        .split("\n")
        .forEach((l) => console.log(`[${service.name}] ${l}`)),
    );
  }
  child.on("error", (e) => console.error(`[${service.name}] ${e.message}`));
  child.on("close", (code) => {
    running.delete(service.name);
    if (stopping) return void (running.size || process.exit(0));
    if (service.optional && code === 0) return;
    service.crashes = Date.now() - began < 10_000 ? (service.crashes ?? 0) + 1 : 1;
    if (service.crashes > 5)
      return console.error(`[${service.name}] keeps stopping, so it won't be restarted. See the messages above.`);
    console.log(`[${service.name}] stopped (${code}), restarting`);
    setTimeout(() => stopping || start(service), 2000);
  });
}
function stop() {
  const force = stopping;
  if (!stopping)
    console.log(
      "\nStopping. A voice being made, or the current part of a video, is finished first. Pressing Ctrl+C again stops now, and can lose a voice you paid for.",
    );
  stopping = true;
  for (const child of running.values()) {
    // Politely, only the service itself; a forced stop also ends its browsers and ffmpeg.
    try {
      process.kill(force ? -child.pid : child.pid, force ? "SIGKILL" : "SIGTERM");
    } catch {}
  }
  if (!running.size) process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
services.forEach(start);
console.log(`\nStory studio: http://localhost:${port}\n`);
