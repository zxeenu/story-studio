import type { ChannelId, Story } from "@vd/core";
import { sql } from "drizzle-orm";
import { foreignKey, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

export const stories = sqliteTable("stories", {
  /** Short name used in web addresses. It stays the same when the title changes. */
  slug: text().primaryKey(),
  /** The version the studio shows and makes videos from. */
  version: integer().notNull(),
  createdAt: time("created_at").notNull().default(now),
  updatedAt: time("updated_at").notNull().default(now),
  /** Left out when every story is written to stories/, which git keeps. */
  private: integer({ mode: "boolean" }).notNull().default(false),
});

/**
 * What a story says, version by version. Versions from a file, and those a video was made
 * from, are never changed; editing one starts the next.
 */
export const storyVersions = sqliteTable(
  "story_versions",
  {
    storySlug: text("story_slug")
      .notNull()
      .references(() => stories.slug, { onDelete: "cascade" }),
    version: integer().notNull(),
    origin: text({ enum: ["file", "studio"] }).notNull(),
    content: text({ mode: "json" }).$type<Story>().notNull(),
    createdAt: time("created_at").notNull().default(now),
    updatedAt: time("updated_at").notNull().default(now),
  },
  (t) => [primaryKey({ columns: [t.storySlug, t.version] })],
);

/** One press of "Make video". Its jobs live in the queue; what was asked for and what came out live here. */
export const videos = sqliteTable(
  "videos",
  {
    id: text().primaryKey(),
    storySlug: text("story_slug").references(() => stories.slug, { onDelete: "set null" }),
    /** The story version it was made from, when known. */
    storyVersion: integer("story_version"),
    title: text().notNull(),
    draft: integer({ mode: "boolean" }).notNull(),
    music: integer({ mode: "boolean" }).notNull(),
    /** Used for every scene in place of the story's own backgrounds. */
    background: text(),
    /** The story as it was when the video was made, so it can be made again. */
    snapshot: text({ mode: "json" }).$type<Story>().notNull(),
    createdAt: time("created_at").notNull().default(now),
    /** Empty until every part is ready. */
    finishedAt: time("finished_at"),
    /** Empty until someone, or the auto-approve setting, says it can be posted. */
    approvedAt: time("approved_at"),
  },
  (t) => [index("videos_created").on(t.createdAt)],
);

export const parts = sqliteTable(
  "parts",
  {
    videoId: text("video_id")
      .notNull()
      .references(() => videos.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    /** File name inside out/ready/<video id>. */
    file: text().notNull(),
    duration: real().notNull(),
    description: text().notNull(),
    /** Seconds into the part to take the cover image from. Empty means the default. */
    coverAt: real("cover_at"),
  },
  (t) => [primaryKey({ columns: [t.videoId, t.number] })],
);

/** A part on one channel. There is no row until something is changed or posted there. */
export const posts = sqliteTable(
  "posts",
  {
    videoId: text("video_id").notNull(),
    part: integer().notNull(),
    channel: text().$type<ChannelId>().notNull(),
    /** Empty means the usual caption: the part's description and the channel's hashtags. */
    caption: text(),
    postedAt: time("posted_at"),
    /** Where it is on its way to the channel's drafts. Empty if it was never sent. */
    draftState: text("draft_state", { enum: ["waiting", "sending", "processing", "sent", "posted", "failed"] }),
    /** The channel's own id for the draft. */
    draftId: text("draft_id"),
    draftError: text("draft_error"),
    /** When someone, or the auto-send setting, last asked for it to be sent. */
    draftAt: time("draft_at"),
    url: text(),
  },
  (t) => [
    primaryKey({ columns: [t.videoId, t.part, t.channel] }),
    foreignKey({ columns: [t.videoId, t.part], foreignColumns: [parts.videoId, parts.number] }).onDelete("cascade"),
  ],
);

/** Notes about files in assets/. The files themselves decide what exists. */
export const assets = sqliteTable(
  "assets",
  {
    kind: text({ enum: ["clips", "music", "sfx"] }).notNull(),
    name: text().notNull(),
    credit: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.name] })],
);

/** Choices made on the Settings page. One that was never changed has no row. */
export const settings = sqliteTable("settings", {
  name: text().primaryKey(),
  value: text({ mode: "json" }).$type<unknown>().notNull(),
});

/** Voices with a name of their own, such as "Bean". Stories keep the voice itself too, so they still work without this. */
export const voicePresets = sqliteTable("voice_presets", {
  name: text().primaryKey(),
  voice: text().notNull(),
  /** How fast it reads as the narrator. Characters keep the pace of the story around them. */
  speed: real(),
});

/** One-time steps that have been done, such as adding the sample stories. */
export const done = sqliteTable("done", { step: text().primaryKey(), at: time("at").notNull().default(now) });

/** A story that a chat tells together, one request at a time. The one of each chat that was opened last gets the new ones. */
export const sagas = sqliteTable(
  "sagas",
  {
    id: text().primaryKey(),
    chatId: integer("chat_id").notNull(),
    chatTitle: text("chat_title"),
    name: text().notNull(),
    /** What is true from the start, in the admin's own words. */
    context: text().notNull().default(""),
    openedAt: time("opened_at").notNull().default(now),
    createdAt: time("created_at").notNull().default(now),
  },
  (t) => [index("sagas_chat").on(t.chatId, t.openedAt)],
);

/** What people added to a saga, one for each episode. Kept as long as the saga is, unlike the requests themselves. */
export const sagaPrompts = sqliteTable(
  "saga_prompts",
  {
    /** The id of the request. */
    id: text().primaryKey(),
    sagaId: text("saga_id")
      .notNull()
      .references(() => sagas.id, { onDelete: "cascade" }),
    fromName: text("from_name").notNull(),
    text: text().notNull(),
    storySlug: text("story_slug"),
    /** How its story ended, in a sentence, so that later episodes know. */
    outcome: text().notNull().default(""),
    createdAt: time("created_at").notNull().default(now),
  },
  (t) => [index("saga_prompts_saga").on(t.sagaId, t.createdAt)],
);

/** A story someone asked for in a chat, and how far it is. The studio's own notes about an event from Sprentor. */
export const requests = sqliteTable("requests", {
  /** The event's id. Adding a row claims it, so it's only ever picked up once. */
  id: text().primaryKey(),
  /** `posting` is only there while a part is being sent. Found later, nobody knows whether it arrived. */
  state: text({ enum: ["writing", "making", "posting", "done", "failed", "expired"] }).notNull(),
  fromName: text("from_name").notNull(),
  chatId: integer("chat_id").notNull(),
  messageId: integer("message_id").notNull(),
  text: text().notNull(),
  staleAt: time("stale_at").notNull(),
  storySlug: text("story_slug"),
  videoId: text("video_id"),
  sentParts: integer("sent_parts").notNull().default(0),
  tries: integer().notNull().default(0),
  error: text(),
  /** The kind of story, when it isn't the one from the settings. */
  style: text(),
  /** The saga it adds to, or makes a remix of. */
  sagaId: text("saga_id"),
  remix: integer({ mode: "boolean" }).notNull().default(false),
  createdAt: time("created_at").notNull().default(now),
});
