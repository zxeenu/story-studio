/**
 * Brings the database up to date: applies new migrations, and adds the sample stories to
 * a new database once, so deleting them later sticks. Quick and safe to repeat.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { storySchema } from "@vd/core";
import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { client, db, isLocal } from "./client";
import { createStory } from "./index";
import { done } from "./schema";

// Lets the studio read while the worker writes. Turso manages this itself.
if (isLocal) await client.execute("pragma journal_mode = wal");
await migrate(db, { migrationsFolder: path.resolve(import.meta.dirname, "../migrations") });

const step = "sample-stories";
if (!(await db.select().from(done).where(eq(done.step, step))).length) {
  const folder = path.resolve(import.meta.dirname, "../../../stories");
  for (const file of (await readdir(folder)).filter((f) => f.endsWith(".json"))) {
    await createStory(storySchema.parse(JSON.parse(await readFile(path.join(folder, file), "utf8"))));
  }
  await db.insert(done).values({ step });
}
client.close();
