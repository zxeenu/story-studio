/** Runs the story writer next to the studio. Ends quietly when it's turned off. */
import "@vd/core/env";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { ollamaEnv, ownOllama, writerModels, writerOn } from "./writer";

if (!writerOn()) process.exit(0);
if (!existsSync(ownOllama)) {
  console.log("The story writer is on but isn't downloaded yet. Run npm run setup, then start the studio again.");
  process.exit(0);
}
if (await writerModels()) {
  console.log("The story writer is already running.");
  process.exit(0);
}
const child = spawn(ownOllama, ["serve"], { env: ollamaEnv(), stdio: ["ignore", "ignore", "pipe"] });
// It logs every request. Only problems are worth showing.
child.stderr.on("data", (d) => {
  for (const l of String(d).split("\n")) if (/level=(ERROR|FATAL)|^(Error|panic)/.test(l)) console.error(l);
});
child.on("error", (e) => {
  console.error(e.message);
  process.exit(1);
});
child.on("close", (code) => process.exit(stopping ? 0 : code || 1));
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.on(signal, () => {
    stopping = true;
    child.kill();
  });
