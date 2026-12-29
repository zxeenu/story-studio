/** The story events database. It's optional: without STORY_EVENTS_URL in .env there is none. */
import "@vd/core/env";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { connection } from "./client";

/** Makes the events table, or brings it up to date. Returns false when there's no events database. */
export async function prepareEvents() {
  const url = process.env.STORY_EVENTS_URL;
  if (!url) return false;
  if (url === connection.url) throw new Error("STORY_EVENTS_URL must be a database of its own, not the one with your stories.");
  const client = createClient({ url, authToken: process.env.STORY_EVENTS_TOKEN || undefined });
  try {
    await migrate(drizzle({ client }), { migrationsFolder: path.resolve(import.meta.dirname, "../migrations-events") });
  } finally {
    client.close();
  }
  return true;
}
