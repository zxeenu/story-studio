import type { Story } from "@vd/core";
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

export const stories = sqliteTable("stories", {
  /** Short name used in web addresses. It stays the same when the title changes. */
  slug: text().primaryKey(),
  /** The version the studio shows and makes videos from. */
  version: integer().notNull(),
  createdAt: time("created_at").notNull().default(now),
  updatedAt: time("updated_at").notNull().default(now),
});

/**
 * What a story says, version by version. Versions from a file, and those a video was made
 * from, are never changed; editing one starts the next.
 */
export const storyVersions = sqliteTable(
  "story_versions",
  {
    storySlug: text("story_slug").notNull().references(() => stories.slug, { onDelete: "cascade" }),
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
  },
  (t) => [index("videos_created").on(t.createdAt)],
);

export const parts = sqliteTable(
  "parts",
  {
    videoId: text("video_id").notNull().references(() => videos.id, { onDelete: "cascade" }),
    number: integer().notNull(),
    /** File name inside out/ready/<video id>. */
    file: text().notNull(),
    duration: real().notNull(),
    description: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.videoId, t.number] })],
);

/** Notes about files in assets/. The files themselves decide what exists. */
export const assets = sqliteTable(
  "assets",
  {
    kind: text({ enum: ["clips", "music"] }).notNull(),
    name: text().notNull(),
    credit: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.name] })],
);

/** One-time steps that have been done, such as adding the sample stories. */
export const done = sqliteTable("done", { step: text().primaryKey(), at: time("at").notNull().default(now) });
