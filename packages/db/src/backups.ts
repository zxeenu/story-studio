import { existsSync } from "node:fs";
import { copyFile, mkdir, readdir, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@libsql/client";
import { PermanentError } from "@vd/core";
import { client, connection, isLocal } from "./client";

/** Turso keeps its own backups, so this is only for a file on this computer. */
const DIR = isLocal ? path.resolve(process.env.BACKUP_DIR || path.join(path.dirname(connection.url.slice(5)), "backups")) : null;
const KEEP = { daily: 7, other: 5 };
const NAME = /^studio-(\d{4}-\d\d-\d\d)(?:-(\d{6})-(manual|before-fresh|before-restore))?\.sqlite$/;

export type Reason = "daily" | "manual" | "before-fresh" | "before-restore";
export type Backup = { name: string; reason: Reason; at: number; size: number };

const two = (n: number) => String(n).padStart(2, "0");
const today = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const clock = (d = new Date()) => `${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const text = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Tables that belong to the studio, not to SQLite or Turso. */
export async function tablesIn(from = client) {
  const { rows } = await from.execute("select name from sqlite_master where type = 'table'");
  return rows.map((r) => String(r.name)).filter((n) => !/^(sqlite_|_litestream|libsql_)/.test(n));
}

/** Stories marked private. Plain SQL, because the tables may be from an older version. */
export async function privateStories(): Promise<string[]> {
  if (!(await tablesIn()).includes("stories")) return [];
  const { rows: columns } = await client.execute("pragma table_info(stories)");
  if (!columns.some((c) => c.name === "private")) return [];
  return (await client.execute("select slug from stories where private")).rows.map((r) => String(r.slug));
}

/** Newest first. */
export async function listBackups(): Promise<Backup[]> {
  if (!DIR || !existsSync(DIR)) return [];
  const found = (await readdir(DIR)).map((name) => NAME.exec(name)).filter((m) => m !== null);
  const all = await Promise.all(found.map(async (m) => {
    const info = await stat(path.join(DIR, m[0]));
    return { name: m[0], reason: (m[3] ?? "daily") as Reason, at: info.mtimeMs, size: info.size };
  }));
  return all.sort((a, b) => b.at - a.at);
}
export const backupFolder = DIR;

async function check(file: string) {
  const copy = createClient({ url: `file:${file}` });
  try {
    // Fails with an unclear message when it isn't a database at all.
    const { rows } = await copy.execute("pragma quick_check").catch(() => ({ rows: [] }));
    if (String(Object.values(rows[0] ?? {})[0]) !== "ok") throw new PermanentError("That backup is damaged, so it can't be used.");
    if (!(await tablesIn(copy)).includes("stories")) throw new PermanentError("That backup has no stories in it, so it can't be used.");
  } finally {
    copy.close();
  }
}

/** Copy the database, check the copy, and clear out old ones. Safe while the studio is in use. */
export async function backUp(reason: Reason): Promise<string | null> {
  if (!DIR) return null;
  await mkdir(DIR, { recursive: true });
  const name = `studio-${today()}${reason === "daily" ? "" : `-${clock()}-${reason}`}.sqlite`;
  const partial = path.join(DIR, `.${name}.${process.pid}.partial`);
  try {
    await rm(partial, { force: true });
    await client.execute({ sql: "vacuum into ?", args: [partial] });
    await check(partial);
    await rename(partial, path.join(DIR, name));
  } finally {
    await rm(partial, { force: true });
  }
  const all = (await listBackups()).filter((b) => b.name !== name);
  const old = [...all.filter((b) => b.reason === "daily").slice(KEEP.daily - (reason === "daily" ? 1 : 0)), ...all.filter((b) => b.reason !== "daily").slice(KEEP.other - (reason === "daily" ? 0 : 1))];
  for (const b of old) await rm(path.join(DIR, b.name));
  return name;
}

/** The daily backup, unless today's is there. */
export async function backUpDaily() {
  if (!DIR || existsSync(path.join(DIR, `studio-${today()}.sqlite`))) return null;
  return backUp("daily");
}

/**
 * Put a backup back, after backing up what is there now. It changes the database in place and
 * all at once, so a running studio keeps working. Returns the stories
 * that were private, to pass to `prepareDatabase`: the backup may be from before they were marked.
 */
export async function restore(name: string) {
  const found = (await listBackups()).find((b) => b.name === name);
  if (!DIR || !found) throw new PermanentError("That backup no longer exists.");
  const file = path.join(DIR, name);
  await check(file);
  const wasPrivate = await privateStories();
  const source = createClient({ url: `file:${file}` });
  const tables = await tablesIn(source);
  const { rows } = await source.execute("select type, tbl_name, sql from sqlite_master where sql is not null and type in ('table', 'index')").finally(() => source.close());
  const made = rows.filter((r) => tables.includes(String(r.tbl_name)));
  // Clearing out old backups must not remove the one being restored, so copy its data first.
  const keep = path.join(DIR, `.restoring.${process.pid}`);
  const script = [
    `attach ${text(keep)} as backup`,
    "pragma foreign_keys = off",
    "begin immediate",
    ...(await tablesIn()).map((t) => `drop table main.${quoted(t)}`),
    ...made.filter((r) => r.type === "table").map((r) => String(r.sql)),
    ...tables.map((t) => `insert into main.${quoted(t)} select * from backup.${quoted(t)}`),
    ...made.filter((r) => r.type === "index").map((r) => String(r.sql)),
    "commit",
  ];
  await copyFile(file, keep);
  try {
    await backUp("before-restore");
    // A connection of its own, so a failure half way is rolled back when it closes.
    const target = createClient({ ...connection, timeout: 10_000 });
    try {
      await target.executeMultiple(`${script.join(";\n")};`);
    } finally {
      target.close();
    }
  } finally {
    await rm(keep, { force: true });
  }
  return wasPrivate;
}
