import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** What was asked for in a chat. Sprentor writes these, and expects exactly these fields. */
export type StoryRequest = {
  chatId: number;
  messageId: number;
  chatTitle: string;
  fromId: number;
  fromName: string;
  text: string;
};

/**
 * Things that happened elsewhere, in a database of their own that Sprentor can also reach.
 * Sprentor writes plain SQL, so a new column needs a default or must be allowed to be empty.
 */
export const events = sqliteTable("events", {
  /** Made from the chat and message, so the same message can't be added twice. */
  id: text().primaryKey(),
  type: text().$type<"story.requested">().notNull(),
  at: integer({ mode: "timestamp_ms" }).notNull(),
  /** From then on it's too old to start on, or to post. */
  staleAt: integer("stale_at", { mode: "timestamp_ms" }).notNull(),
  payload: text({ mode: "json" }).$type<StoryRequest>().notNull(),
});
