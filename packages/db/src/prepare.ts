import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rmdir } from "node:fs/promises";
import path from "node:path";
import { client, dataFolder } from "./client";
import { prepareEvents } from "./events";
import { prepareDatabase } from "./migrate";

await prepareDatabase();
// The studio works without it, so trouble here is only mentioned.
await prepareEvents().catch((e: Error) =>
  console.warn(
    `Couldn't prepare the story events database. Check STORY_EVENTS_URL and STORY_EVENTS_TOKEN in .env. (${e.message})`,
  ),
);

// Voiceovers used to be kept among the output files.
const root = path.resolve(import.meta.dirname, "../../..");
const old = path.join(root, "out/.speech");
if (dataFolder === path.join(root, "data") && existsSync(old)) {
  const home = path.join(dataFolder, "voiceovers");
  await mkdir(home, { recursive: true });
  for (const name of await readdir(old))
    if (!existsSync(path.join(home, name))) await rename(path.join(old, name), path.join(home, name));
  await rmdir(old).catch(() => {});
}

client.close();
