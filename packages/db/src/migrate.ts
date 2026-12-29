import path from "node:path";
import { eq, inArray } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, isLocal } from "./client";
import { ingestStories } from "./ingest";
import { done, stories } from "./schema";

export const migrationsFolder = path.resolve(import.meta.dirname, "../migrations");

/**
 * Brings the database up to date: applies new migrations, and adds the sample stories to
 * a new database once, so deleting them later sticks. Quick and safe to repeat.
 * After a reset or restore, `wasPrivate` keeps those stories private.
 */
export async function prepareDatabase(wasPrivate: string[] = []) {
  await update();
  if (wasPrivate.length) await db.update(stories).set({ private: true }).where(inArray(stories.slug, wasPrivate));
}

async function update() {
  // Lets the studio read while the worker writes. Turso manages this itself.
  if (isLocal) await client.execute("pragma journal_mode = wal");
  await migrate(db, { migrationsFolder });
  const step = "sample-stories";
  if ((await db.select().from(done).where(eq(done.step, step))).length) return;
  await ingestStories();
  await db.insert(done).values({ step });
}
