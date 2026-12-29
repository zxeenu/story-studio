import path from "node:path";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, isLocal } from "./client";
import { ingestStories } from "./ingest";
import { done } from "./schema";

/**
 * Brings the database up to date: applies new migrations, and adds the sample stories to
 * a new database once, so deleting them later sticks. Quick and safe to repeat.
 */
export async function prepareDatabase() {
  // Lets the studio read while the worker writes. Turso manages this itself.
  if (isLocal) await client.execute("pragma journal_mode = wal");
  await migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, "../migrations") });
  const step = "sample-stories";
  if ((await db.select().from(done).where(eq(done.step, step))).length) return;
  await ingestStories();
  await db.insert(done).values({ step });
}
