/** The story events database. It's optional: without STORY_EVENTS_URL in .env there is none. */
import "@vd/core/env";
import path from "node:path";
import { createClient } from "@libsql/client";
import { asc, desc, gt, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { connection } from "./client";
import { events } from "./events-schema";

export type StoryEvent = typeof events.$inferSelect;
export const eventsOn = () => !!process.env.STORY_EVENTS_URL;

function open() {
  const url = process.env.STORY_EVENTS_URL!;
  if (url === connection.url)
    throw new Error("STORY_EVENTS_URL must be a database of its own, not the one with your stories.");
  return createClient({ url, authToken: process.env.STORY_EVENTS_TOKEN || undefined });
}
let shared: ReturnType<typeof drizzle> | null = null;
const db = () => (shared ??= drizzle({ client: open() }));

/** Requests that aren't too old yet, oldest first. */
export const freshEvents = async (): Promise<StoryEvent[]> =>
  (await db().select().from(events).where(gt(events.staleAt, new Date())).orderBy(asc(events.at))).filter(
    (e) => e.type === "story.requested",
  );
/** Everything in there, newest first. */
export const allEvents = () => db().select().from(events).orderBy(desc(events.at)).limit(500);
/** These hold what people wrote, so they aren't kept for ever. Sprentor only needs the last 24 hours, for its daily limit. */
export const clearEvents = () =>
  db()
    .delete(events)
    .where(lt(events.at, new Date(Date.now() - 30 * 86400_000)));

/** Makes the events table, or brings it up to date. Returns false when there's no events database. */
export async function prepareEvents() {
  if (!eventsOn()) return false;
  const client = open();
  try {
    await migrate(drizzle({ client }), { migrationsFolder: path.resolve(import.meta.dirname, "../migrations-events") });
  } finally {
    client.close();
  }
  return true;
}
