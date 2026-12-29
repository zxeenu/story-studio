/**
 * Empties the database and starts again from the files in stories/.
 *   npm run db:fresh            asks first
 *   npm run db:fresh -- --yes   doesn't ask
 */
import { backUp, privateStories, tablesIn } from "./backups";
import { client, connection, isLocal } from "./client";
import { confirmed } from "./confirm";
import { checkStories } from "./ingest";
import { prepareDatabase } from "./migrate";

const stop = (message: string, code: number) => {
  console.log(message);
  client.close();
  process.exit(code);
};

// Before anything is removed, so a mistake in a file can't leave the database empty.
const files = await checkStories().catch((e: Error) => stop(e.message.replace("Nothing was added.", "Nothing was changed."), 1));

const tables = await tablesIn();
// Plain SQL, because the old tables may not match the code any more.
const read = async (table: string, sql: string) => (tables.includes(table) ? (await client.execute(sql).catch(() => null))?.rows ?? [] : []);
const lost = (await read("stories", "select slug from stories order by slug")).map((r) => String(r.slug)).filter((slug) => !files.has(slug));
const hidden = await privateStories();
const lostPrivate = lost.filter((slug) => hidden.includes(slug));
const videos = (await read("videos", "select id from videos")).length;
const making = (await read("videos", "select id from videos where finished_at is null")).length;

console.log(`This empties the database (${isLocal ? connection.url.slice(5) : new URL(connection.url).host}):
  - every story, with all versions and studio edits${lost.length ? `\n  - these stories have no file in stories/, so they won't come back by themselves: ${lost.join(", ")}` : ""}
  - the list of videos (${videos})${making ? `, including ${making} not finished, which will fail` : ""}. Finished files stay in out/ready
  - credits for clips and music. The clips and music themselves stay
${isLocal ? "A backup is saved first, for npm run db:restore. " : ""}To keep stories and edits, run npm run export before this.${lostPrivate.length ? ` It leaves out private stories (${lostPrivate.join(", ")}), so only ${isLocal ? "the backup" : "a copy you download"} will have those.` : ""}
Then it adds what's in stories/: ${[...files.keys()].join(", ") || "nothing, it has no .json files"}.`);

if (await confirmed("Empty it and start again?", "npm run db:fresh --")) {
  if (tables.includes("stories")) await backUp("before-fresh");
  // All or nothing, with foreign keys off. Emptying the file in place keeps a running studio connected.
  await client.migrate(tables.map((t) => `drop table "${t.replaceAll('"', '""')}"`));
  await prepareDatabase(hidden);
  console.log(`\nDone. Stories in the database: ${files.size}.`);
}
client.close();
