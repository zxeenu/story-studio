import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** What was asked for in a chat. Sprentor writes these, and expects exactly these fields. */
export type StoryRequest = {
  chatId: number;
  messageId: number;
  chatTitle: string;
  fromId: number;
  fromName: string;
  text: string;
};

/** The admin's `.story-set`: the words after it. */
export type SettingsRequest = Pick<StoryRequest, "chatId" | "messageId" | "text">;

/**
 * Things that happened elsewhere, in a database of their own that Sprentor can also reach.
 * Sprentor writes plain SQL, so a new column needs a default or must be allowed to be empty.
 */
export const events = sqliteTable("events", {
  /** Made from the chat and message, so the same message can't be added twice. */
  id: text().primaryKey(),
  type: text().$type<"story.requested" | "settings.requested">().notNull(),
  at: integer({ mode: "timestamp_ms" }).notNull(),
  /** From then on it's too old to start on, or to post. */
  staleAt: integer("stale_at", { mode: "timestamp_ms" }).notNull(),
  payload: text({ mode: "json" }).$type<StoryRequest | SettingsRequest>().notNull(),
});

/**
 * What the studio has to say about a message in a chat. Only the studio adds these. Sprentor shows them in the chat
 * with plain SQL, and only ever fills in `seen_at`.
 */
export const updates = sqliteTable(
  "updates",
  {
    /** The event it's about, so there is one for each at most. */
    id: text().primaryKey(),
    type: text({ enum: ["story.posted", "story.failed", "settings.answered", "settings.refused"] }).notNull(),
    at: integer({ mode: "timestamp_ms" }).notNull(),
    chatId: integer("chat_id").notNull(),
    messageId: integer("message_id").notNull(),
    /** To send as a reply. */
    text: text(),
    seenAt: integer("seen_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("updates_unseen").on(t.seenAt, t.at)],
);
