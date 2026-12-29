/**
 * Everything the app reads and writes. Related changes go in one batch: it either all
 * happens or none of it does, and takes one round trip when the database is remote.
 * Child rows are removed by hand because Turso may not enforce foreign keys.
 */
import { PermanentError, storySchema, type Story } from "@vd/core";
import { and, count, desc, eq, isNotNull } from "drizzle-orm";
import { client, db } from "./client";
import { assets, parts, scenes, stories, videos } from "./schema";

export const closeDatabase = () => client.close();

type StoryRow = typeof stories.$inferSelect;
type SceneRow = typeof scenes.$inferSelect;

const toStory = (row: StoryRow, own: SceneRow[]): Story =>
  storySchema.parse({
    title: row.title,
    voice: row.voice,
    background: row.background,
    music: row.music ?? undefined,
    recap: row.recap ?? undefined,
    hashtags: row.hashtags,
    split: { targetSeconds: row.targetSeconds, minSeconds: row.minSeconds },
    scenes: own.map((s) => ({ text: s.text, background: s.background ?? undefined, emphasis: s.emphasis, breakAfter: s.breakAfter })),
  });

const storyColumns = (story: Story) => ({
  title: story.title,
  voice: story.voice,
  background: story.background,
  music: story.music ?? null,
  recap: story.recap ?? null,
  hashtags: story.hashtags,
  targetSeconds: story.split.targetSeconds,
  minSeconds: story.split.minSeconds,
});
const sceneRows = (storySlug: string, story: Story) =>
  story.scenes.map((s, position) => ({ storySlug, position, text: s.text, background: s.background ?? null, emphasis: s.emphasis, breakAfter: s.breakAfter }));

export async function listStories() {
  const rows = await db
    .select({ slug: stories.slug, title: stories.title, changedAt: stories.updatedAt, scenes: count(scenes.id) })
    .from(stories)
    .leftJoin(scenes, eq(scenes.storySlug, stories.slug))
    .groupBy(stories.slug)
    .orderBy(desc(stories.updatedAt));
  return rows.map((r) => ({ ...r, changedAt: r.changedAt.getTime() }));
}

export async function getStory(slug: string): Promise<Story> {
  const [[row], own] = await db.batch([
    db.select().from(stories).where(eq(stories.slug, slug)),
    db.select().from(scenes).where(eq(scenes.storySlug, slug)).orderBy(scenes.position),
  ]);
  if (!row) throw new PermanentError("That story no longer exists.");
  return toStory(row, own);
}

function isDuplicate(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/.test(error.message) || isDuplicate(error.cause);
}

export const insertStory = (slug: string, story: Story) =>
  db.batch([
    db.insert(stories).values({ slug, ...storyColumns(story) }),
    db.delete(scenes).where(eq(scenes.storySlug, slug)),
    db.insert(scenes).values(sceneRows(slug, story)),
  ]);

/** Save a new story under a short name made from its title. */
export async function createStory(story: Story): Promise<string> {
  const base = story.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-|-$/g, "") || "story";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    try {
      await insertStory(slug, story);
      return slug;
    } catch (e) {
      if (!isDuplicate(e) || n > 200) throw e;
    }
  }
}

export async function saveStory(slug: string, story: Story) {
  const found = await db.select({ slug: stories.slug }).from(stories).where(eq(stories.slug, slug));
  if (!found.length) throw new PermanentError("That story no longer exists.");
  await db.batch([
    db.update(stories).set({ ...storyColumns(story), updatedAt: new Date() }).where(eq(stories.slug, slug)),
    db.delete(scenes).where(eq(scenes.storySlug, slug)),
    db.insert(scenes).values(sceneRows(slug, story)),
  ]);
}

/** Videos already made from the story stay. */
export const deleteStory = (slug: string) =>
  db.batch([
    db.update(videos).set({ storySlug: null }).where(eq(videos.storySlug, slug)),
    db.delete(scenes).where(eq(scenes.storySlug, slug)),
    db.delete(stories).where(eq(stories.slug, slug)),
  ]);

/** Which stories use which files. */
export async function storyFiles() {
  const [rows, own] = await db.batch([
    db.select({ slug: stories.slug, title: stories.title, music: stories.music, background: stories.background }).from(stories),
    db.selectDistinct({ slug: scenes.storySlug, background: scenes.background }).from(scenes).where(isNotNull(scenes.background)),
  ]);
  return rows.map((r) => ({ title: r.title, music: r.music, clips: new Set([r.background, ...own.filter((s) => s.slug === r.slug).map((s) => s.background!)]) }));
}

export type NewVideo = { id: string; storySlug: string; story: Story; draft: boolean; music: boolean; background: string | null };
export type NewPart = { number: number; file: string; duration: number; description: string };

export async function createVideo({ id, storySlug, story, draft, music, background }: NewVideo) {
  const [source] = await db.select({ slug: stories.slug }).from(stories).where(eq(stories.slug, storySlug));
  await db.insert(videos).values({ id, storySlug: source?.slug ?? null, title: story.title, draft, music, background, snapshot: story });
}

/** Newest first, each with its finished parts. */
export async function listVideos() {
  const columns = { id: videos.id, title: videos.title, draft: videos.draft, background: videos.background, createdAt: videos.createdAt, finishedAt: videos.finishedAt };
  const [rows, made] = await db.batch([
    db.select(columns).from(videos).orderBy(desc(videos.createdAt)),
    db.select().from(parts).orderBy(parts.number),
  ]);
  return rows.map((v) => ({ ...v, parts: made.filter((p) => p.videoId === v.id) }));
}

export async function getVideo(id: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, id));
  if (!row) throw new PermanentError("That video no longer exists.");
  return { ...row, story: storySchema.parse(row.snapshot) };
}

export const finishVideo = (id: string, made: NewPart[]) =>
  db.batch([
    db.delete(parts).where(eq(parts.videoId, id)),
    db.insert(parts).values(made.map((p) => ({ videoId: id, ...p }))),
    db.update(videos).set({ finishedAt: new Date() }).where(eq(videos.id, id)),
  ]);

export const deleteVideo = (id: string) => db.batch([db.delete(parts).where(eq(parts.videoId, id)), db.delete(videos).where(eq(videos.id, id))]);

/** Credit lines by file, such as "music/song.mp3". */
export async function readCredits(): Promise<Record<string, string>> {
  return Object.fromEntries((await db.select().from(assets)).map((a) => [`${a.kind}/${a.name}`, a.credit]));
}

export async function saveCredit(kind: "clips" | "music", name: string, credit: string) {
  if (!credit) await db.delete(assets).where(and(eq(assets.kind, kind), eq(assets.name, name)));
  else await db.insert(assets).values({ kind, name, credit }).onConflictDoUpdate({ target: [assets.kind, assets.name], set: { credit } });
}
