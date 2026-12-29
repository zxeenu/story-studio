import type { Story } from "@vd/core";
import { sql } from "drizzle-orm";
import { index, integer, primaryKey, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const now = sql`(cast(unixepoch('subsec') * 1000 as integer))`;

export const stories = sqliteTable("stories", {
  /** Short name used in web addresses. It stays the same when the title changes. */
  slug: text().primaryKey(),
  title: text().notNull(),
  voice: text().notNull(),
  background: text().notNull(),
  music: text(),
  recap: text(),
  hashtags: text({ mode: "json" }).$type<string[]>().notNull(),
  targetSeconds: real("target_seconds").notNull(),
  minSeconds: real("min_seconds").notNull(),
  createdAt: time("created_at").notNull().default(now),
  updatedAt: time("updated_at").notNull().default(now),
});

export const scenes = sqliteTable(
  "scenes",
  {
    id: integer().primaryKey(),
    storySlug: text("story_slug").notNull().references(() => stories.slug, { onDelete: "cascade" }),
    position: integer().notNull(),
    text: text().notNull(),
    background: text(),
    emphasis: text({ mode: "json" }).$type<string[]>().notNull(),
    breakAfter: integer("break_after", { mode: "boolean" }).notNull(),
  },
  (t) => [uniqueIndex("scenes_story_position").on(t.storySlug, t.position)],
);

/** One press of "Make video". Its jobs live in the queue; what was asked for and what came out live here. */
export const videos = sqliteTable(
  "videos",
  {
    id: text().primaryKey(),
    storySlug: text("story_slug").references(() => stories.slug, { onDelete: "set null" }),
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
