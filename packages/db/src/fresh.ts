/**
 * Empties the database and starts again from the files in stories/.
 *   npm run db:fresh            asks first
 *   npm run db:fresh -- --yes   doesn't ask
 */
import { createInterface } from "node:readline/promises";
import { client, connection, isLocal } from "./client";
import { checkStories } from "./ingest";

// npm keeps "--yes" for itself when the "--" is left out, but passes it on this way.
const yes = process.argv.includes("--yes") || process.env.npm_config_yes === "true";
const stop = (message: string, code: number) => {
  console.log(message);
  client.close();
  process.exit(code);
};

// Before anything is removed, so a mistake in a file can't leave the database empty.
const files = await checkStories().catch((e: Error) => stop(e.message.replace("Nothing was added.", "Nothing was changed."), 1));

const tables = (await client.execute("select name from sqlite_master where type = 'table' and name not like 'sqlite\\_%' escape '\\' and name not like '\\_litestream%' escape '\\' and name not like 'libsql\\_%' escape '\\'")).rows.map((r) => String(r.name));
// Plain SQL, because the old tables may not match the code any more.
const read = async (table: string, sql: string) => (tables.includes(table) ? (await client.execute(sql).catch(() => null))?.rows ?? [] : []);
const lost = (await read("stories", "select slug from stories order by slug")).map((r) => String(r.slug)).filter((slug) => !files.has(slug));
const videos = (await read("videos", "select id from videos")).length;
const making = (await read("videos", "select id from videos where finished_at is null")).length;

console.log(`This empties the database (${isLocal ? connection.url.slice(5) : new URL(connection.url).host}):
  - every story, with all versions and studio edits${lost.length ? `\n  - these stories have no file in stories/, so they will be gone for good: ${lost.join(", ")}` : ""}
  - the list of videos (${videos})${making ? `, including ${making} not finished, which will fail` : ""}. Finished files stay in out/ready
  - credits for clips and music. The clips and music themselves stay
Then it adds what's in stories/: ${[...files.keys()].join(", ") || "nothing, it has no .json files"}.`);

if (!yes) {
  if (!process.stdin.isTTY) stop("\nAdd --yes to go ahead without being asked: npm run db:fresh -- --yes", 1);
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question("\nEmpty it and start again? (y/N) ");
  prompt.close();
  if (!/^y(es)?$/i.test(answer.trim())) stop("Nothing was changed.", 0);
}

// All or nothing, with foreign keys off. Emptying the file in place keeps a running studio connected.
await client.migrate(tables.map((t) => `drop table "${t.replaceAll('"', '""')}"`));
// Creates the tables and adds the stories, as for any new database.
await import("./prepare");
console.log(`\nDone. Stories in the database: ${files.size}.`);
