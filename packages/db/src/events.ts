/** The story events database. It's optional: without STORY_EVENTS_URL in .env there is none. */
import path from "node:path";
import { createClient } from "@libsql/client";
import { env } from "@vd/core/env";
import { and, asc, desc, eq, gt, inArray, lt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { connection } from "./client";
import { events, type SettingsRequest, type StoryRequest, updates } from "./events-schema";

type Event<T> = Omit<typeof events.$inferSelect, "payload"> & { payload: T };
export type StoryEvent = Event<StoryRequest>;
export type Update = Omit<typeof updates.$inferInsert, "at" | "seenAt">;
export const eventsOn = () => !!env.STORY_EVENTS_URL;

function open() {
  const url = env.STORY_EVENTS_URL!;
  if (url === connection.url)
    throw new Error("STORY_EVENTS_URL must be a database of its own, not the one with your stories.");
  return createClient({ url, authToken: env.STORY_EVENTS_TOKEN });
}
let shared: ReturnType<typeof drizzle> | null = null;
const db = () => (shared ??= drizzle({ client: open() }));

/** Requests that aren't too old yet, oldest first. */
export const freshEvents = async (): Promise<StoryEvent[]> =>
  (await db()
    .select()
    .from(events)
    .where(and(eq(events.type, "story.requested"), gt(events.staleAt, new Date())))
    .orderBy(asc(events.at))) as StoryEvent[];
/** Every story asked for, newest first. */
export const allEvents = async () =>
  (await db()
    .select()
    .from(events)
    .where(eq(events.type, "story.requested"))
    .orderBy(desc(events.at))
    .limit(500)) as StoryEvent[];

/** Settings to change that aren't too old, and weren't answered yet, oldest first. */
export async function freshSettings(): Promise<Event<SettingsRequest>[]> {
  const found = await db()
    .select()
    .from(events)
    .where(and(eq(events.type, "settings.requested"), gt(events.staleAt, new Date())))
    .orderBy(asc(events.at));
  if (!found.length) return [];
  const ids = found.map((e) => e.id);
  const answered = new Set(
    (await db().select({ id: updates.id }).from(updates).where(inArray(updates.id, ids))).map((u) => u.id),
  );
  return found.filter((e) => !answered.has(e.id));
}
/** Leaves something for Sprentor to show. Saying it twice does nothing. */
export const addUpdate = (update: Update) =>
  db()
    .insert(updates)
    .values({ ...update, at: new Date() })
    .onConflictDoNothing();
/** These hold what people wrote, so they aren't kept for ever. Sprentor only needs the last 24 hours, for its daily limit. */
export async function clearEvents() {
  const old = new Date(Date.now() - 30 * 86400_000);
  await db().batch([db().delete(events).where(lt(events.at, old)), db().delete(updates).where(lt(updates.at, old))]);
}

/** Makes both tables, or brings them up to date. Returns false when there's no events database. */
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
