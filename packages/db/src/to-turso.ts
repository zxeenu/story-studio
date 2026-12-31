/**
 * Copies the database on this computer to the Turso database that .env names. The local file isn't changed.
 *   npm run db:to-turso            asks first
 *   npm run db:to-turso -- --yes   doesn't ask
 */
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { createClient, type Client } from "@libsql/client";
import { env } from "@vd/core/env";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { backUp, backupFolder, copyDatabase, tablesIn } from "./backups";
import { client, connection, isLocal, localFile } from "./client";
import { confirmed } from "./confirm";
import { migrationsFolder } from "./migrate";

const from = env.LOCAL_DATABASE ?? localFile;
const contents = async (c: Client) =>
  Object.fromEntries(
    await Promise.all(
      (await tablesIn(c))
        .sort()
        .map(async (t) => [
          t,
          (await c.execute(`select * from "${t}" order by 1, 2`)).rows.map((r) => Object.values(r)),
        ]),
    ),
  );
const count = async (c: Client, table: string) =>
  (await tablesIn(c)).includes(table) ? Number((await c.execute(`select count(*) from "${table}"`)).rows[0]![0]) : 0;
const summary = async (c: Client) =>
  `${await count(c, "stories")} stories with ${await count(c, "story_versions")} versions, and ${await count(c, "videos")} videos in the list`;
const inUse = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = connect(port, "127.0.0.1");
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });

async function run() {
  if (isLocal)
    throw new Error(
      "Put DATABASE_URL and DATABASE_AUTH_TOKEN for your Turso database in .env first. See “Keeping the database on Turso” in README.md.",
    );
  if (!existsSync(from)) throw new Error("There is no database on this computer to copy.");
  if (await inUse(env.STUDIO_PORT))
    throw new Error("The studio is running. Stop it with Ctrl+C first, so nothing changes during the copy.");
  const host = new URL(connection.url).host;
  await client.execute("select 1").catch((e: Error) => {
    throw new Error(`Couldn't open ${host}. Check DATABASE_URL and DATABASE_AUTH_TOKEN in .env. (${e.message})`);
  });

  const folder = await mkdtemp(path.join(tmpdir(), "to-turso-"));
  try {
    const original = createClient({ url: `file:${from}`, timeout: 10_000 });
    await original
      .execute({ sql: "vacuum into ?", args: [path.join(folder, "copy.sqlite")] })
      .finally(() => original.close());
    const copy = createClient({ url: `file:${path.join(folder, "copy.sqlite")}` });
    try {
      await migrate(drizzle({ client: copy }), { migrationsFolder });
      const hidden = (await count(copy, "stories"))
        ? Number((await copy.execute("select count(*) from stories where private")).rows[0]![0])
        : 0;
      const there = (await count(client, "stories")) + (await count(client, "videos"));
      console.log(`This copies your local database to ${host}:
  - from this computer: ${await summary(copy)}${hidden ? `\n  - that includes ${hidden} private ${hidden === 1 ? "story" : "stories"}, which will be stored on Turso too` : ""}
  - on Turso now: ${there ? `${await summary(client)}. This is replaced, and backed up to ${backupFolder} first` : "nothing"}
The local file isn't changed.`);
      if (!(await confirmed("Copy it?", "npm run db:to-turso --"))) return;
      if (there) await backUp("before-restore");
      await copyDatabase(copy, client);
      if (!isDeepStrictEqual(await contents(copy), await contents(client)))
        throw new Error("The copy on Turso doesn't match the local database. Run this again. Your local file is fine.");
      console.log("\nCopied and checked. Start the studio with npm run dev, and it uses Turso from now on.");
    } finally {
      copy.close();
    }
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
await run().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
client.close();
