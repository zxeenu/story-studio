/**
 * Everything the app reads and writes. Related changes go in one batch: it either all
 * happens or none of it does, and takes one round trip when the database is remote.
 * Child rows are removed by hand because Turso may not enforce foreign keys.
 */
import { isDeepStrictEqual } from "node:util";
import {
  CHANNEL_IDS,
  channelConfigSchema,
  channelOf,
  PermanentError,
  telegramSettingsSchema,
  type TelegramSettings,
  type ChannelConfig,
  type ChannelId,
  spokenLines,
  storySchema,
  type Story,
} from "@vd/core";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, max, or } from "drizzle-orm";
import { client, db } from "./client";
export { dataFolder } from "./client";
import { assets, parts, posts, requests, sagaPrompts, settings, stories, storyVersions, videos } from "./schema";

export const closeDatabase = () => client.close();

const current = and(eq(storyVersions.storySlug, stories.slug), eq(storyVersions.version, stories.version));
const ofStory = (slug: string) => eq(storyVersions.storySlug, slug);

export async function listStories() {
  const rows = await db
    .select({
      slug: stories.slug,
      version: stories.version,
      content: storyVersions.content,
      changedAt: stories.updatedAt,
      private: stories.private,
      askedBy: requests.fromName,
    })
    .from(stories)
    .innerJoin(storyVersions, current)
    .leftJoin(requests, eq(requests.storySlug, stories.slug))
    .orderBy(desc(stories.updatedAt));
  return rows.map(({ content, changedAt, ...r }) => ({
    ...r,
    title: content.title,
    series: content.series ?? null,
    scenes: content.scenes.length,
    changedAt: changedAt.getTime(),
  }));
}

/** Keep a story out of exports, or let it back in. This isn't an edit, so no version changes. */
export async function setPrivate(slug: string, value: boolean) {
  const changed = await db
    .update(stories)
    .set({ private: value })
    .where(eq(stories.slug, slug))
    .returning({ slug: stories.slug });
  if (!changed.length) throw new PermanentError("That story no longer exists.");
}

/** A story as it stands, and which version that is. */
export async function getStory(slug: string): Promise<{ story: Story; version: number }> {
  const [row] = await db
    .select({ version: stories.version, content: storyVersions.content })
    .from(stories)
    .innerJoin(storyVersions, current)
    .where(eq(stories.slug, slug));
  if (!row) throw new PermanentError("That story no longer exists.");
  return { version: row.version, story: storySchema.parse(row.content) };
}

export type StoryVersion = {
  version: number;
  title: string;
  origin: "file" | "studio";
  changedAt: number;
  videos: number;
};

/** Newest first. */
export async function listVersions(slug: string): Promise<StoryVersion[]> {
  const [rows, made] = await db.batch([
    db.select().from(storyVersions).where(ofStory(slug)).orderBy(desc(storyVersions.version)),
    db
      .select({ version: videos.storyVersion, count: count() })
      .from(videos)
      .where(eq(videos.storySlug, slug))
      .groupBy(videos.storyVersion),
  ]);
  return rows.map((r) => ({
    version: r.version,
    title: r.content.title,
    origin: r.origin,
    changedAt: r.updatedAt.getTime(),
    videos: made.find((m) => m.version === r.version)?.count ?? 0,
  }));
}

/** Go back, or forward, to a version. No version is changed by this. */
export async function useVersion(slug: string, version: number) {
  const [row] = await db
    .select({ version: storyVersions.version })
    .from(storyVersions)
    .where(and(ofStory(slug), eq(storyVersions.version, version)));
  if (!row) throw new PermanentError("That version no longer exists.");
  await db.update(stories).set({ version, updatedAt: new Date() }).where(eq(stories.slug, slug));
}

function isDuplicate(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /UNIQUE constraint failed|SQLITE_CONSTRAINT/.test(error.message) || isDuplicate(error.cause);
}

const insertStory = (slug: string, content: Story, origin: "file" | "studio", isPrivate = false) =>
  db.batch([
    db.insert(stories).values({ slug, version: 1, private: isPrivate }),
    db.delete(storyVersions).where(ofStory(slug)),
    db.insert(storyVersions).values({ storySlug: slug, version: 1, origin, content }),
  ]);

/** Add the next version and make it the current one. */
async function addVersion(slug: string, content: Story, origin: "file" | "studio") {
  const [last] = await db
    .select({ version: max(storyVersions.version) })
    .from(storyVersions)
    .where(ofStory(slug));
  const version = (last?.version ?? 0) + 1;
  await db.batch([
    db.insert(storyVersions).values({ storySlug: slug, version, origin, content }),
    db.update(stories).set({ version, updatedAt: new Date() }).where(eq(stories.slug, slug)),
  ]);
  return version;
}

const plain = (story: Story) => JSON.parse(JSON.stringify(storySchema.parse(story)));

/** The newest version that says exactly this. */
export async function matchVersion(slug: string, story: Story) {
  const versions = await db.select().from(storyVersions).where(ofStory(slug)).orderBy(desc(storyVersions.version));
  return versions.find((v) => isDeepStrictEqual(plain(v.content), plain(story)));
}

/** Record that a file says the same as this version, so later edits must not change it. */
export const fileVersion = (slug: string, version: number) =>
  db
    .update(storyVersions)
    .set({ origin: "file" })
    .where(and(ofStory(slug), eq(storyVersions.version, version)));

export type FileResult = { result: "added" | "new version" | "unchanged"; version: number };

/**
 * Take in a story from a file. Content that matches any version, old or current, changes
 * nothing, so ingesting the same file again never undoes edits made in the studio.
 */
export async function ingestStory(slug: string, story: Story): Promise<FileResult> {
  const [any] = await db.select({ version: storyVersions.version }).from(storyVersions).where(ofStory(slug)).limit(1);
  if (!any) {
    await insertStory(slug, story, "file");
    return { result: "added", version: 1 };
  }
  const same = await matchVersion(slug, story);
  if (!same) return { result: "new version", version: await addVersion(slug, story, "file") };
  await fileVersion(slug, same.version);
  return { result: "unchanged", version: same.version };
}

/** Save a new story under a short name made from its title. */
export async function createStory(story: Story, isPrivate = false): Promise<string> {
  const base =
    story.title
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 60)
      .replace(/^-|-$/g, "") || "story";
  for (let n = 1; ; n++) {
    const slug = n === 1 ? base : `${base}-${n}`;
    try {
      await insertStory(slug, story, "studio", isPrivate);
      return slug;
    } catch (e) {
      if (!isDuplicate(e) || n > 200) throw e;
    }
  }
}

export class ChangedElsewhere extends PermanentError {}

/**
 * Save edits made on top of `base`. They go into that version, unless it came from a file
 * or a video was made from it; then they start the next one. Returns the version saved to.
 */
export async function saveStory(slug: string, story: Story, base: number): Promise<number> {
  const [[row], [used]] = await db.batch([
    db
      .select({ version: stories.version, origin: storyVersions.origin })
      .from(stories)
      .innerJoin(storyVersions, current)
      .where(eq(stories.slug, slug)),
    db
      .select({ count: count() })
      .from(videos)
      .where(and(eq(videos.storySlug, slug), eq(videos.storyVersion, base))),
  ]);
  if (!row) throw new PermanentError("That story no longer exists.");
  if (row.version !== base)
    throw new ChangedElsewhere(`This story is now at version ${row.version}, but you were editing version ${base}.`);
  if (row.origin === "file" || used!.count) return addVersion(slug, story, "studio");
  const updatedAt = new Date();
  await db.batch([
    db
      .update(storyVersions)
      .set({ content: story, updatedAt })
      .where(and(ofStory(slug), eq(storyVersions.version, base))),
    db.update(stories).set({ updatedAt }).where(eq(stories.slug, slug)),
  ]);
  return base;
}

/** Save edits made on top of `base` as a version of their own, whatever became of `base`. */
export async function postVersion(slug: string, story: Story, base: number): Promise<number> {
  const { version } = await getStory(slug);
  if (version !== base)
    throw new ChangedElsewhere(`This story is now at version ${version}, but you were editing version ${base}.`);
  return addVersion(slug, story, "studio");
}

/** Removes every version. Videos already made from the story stay. */
export const deleteStory = (slug: string) =>
  db.batch([
    db.update(videos).set({ storySlug: null }).where(eq(videos.storySlug, slug)),
    db.update(requests).set({ storySlug: null }).where(eq(requests.storySlug, slug)),
    db.update(sagaPrompts).set({ storySlug: null }).where(eq(sagaPrompts.storySlug, slug)),
    db.delete(storyVersions).where(ofStory(slug)),
    db.delete(stories).where(eq(stories.slug, slug)),
  ]);

/** Every version of every story, to tell which voiceovers belong to them. */
export async function spokenVersions() {
  const rows = await db
    .select({ content: storyVersions.content, version: storyVersions.version, now: stories.version })
    .from(storyVersions)
    .innerJoin(stories, eq(stories.slug, storyVersions.storySlug));
  return rows.map(({ content, version, now }) => {
    const { story, recap } = spokenLines(storySchema.parse(content));
    return { title: content.title, current: version === now, lines: recap ? [...story, recap] : story };
  });
}

/** A series' episodes, oldest first. */
export async function listEpisodes(name: string) {
  const rows = await db
    .select({ slug: stories.slug, private: stories.private, content: storyVersions.content })
    .from(stories)
    .innerJoin(storyVersions, current);
  return rows
    .flatMap((r) => (r.content.series?.name === name ? [{ ...r, content: storySchema.parse(r.content) }] : []))
    .sort((a, b) => a.content.series!.episode - b.content.series!.episode);
}

/** Which stories use which files, going by their current versions. */
export async function storyFiles() {
  const rows = await db.select({ content: storyVersions.content }).from(stories).innerJoin(storyVersions, current);
  return rows.map(({ content: s }) => ({
    title: s.title,
    music: s.music,
    sounds: new Set(s.scenes.map((x) => x.sound)),
    clips: new Set([s.background, ...s.scenes.map((x) => x.background)]),
  }));
}

export type NewVideo = {
  id: string;
  storySlug: string;
  storyVersion: number | null;
  story: Story;
  draft: boolean;
  music: boolean;
  background: string | null;
};
export type NewPart = { number: number; file: string; duration: number; description: string };

export async function createVideo({ id, storySlug, storyVersion, story, draft, music, background }: NewVideo) {
  const [source] = await db.select({ slug: stories.slug }).from(stories).where(eq(stories.slug, storySlug));
  await db.insert(videos).values({
    id,
    storySlug: source?.slug ?? null,
    storyVersion,
    title: story.title,
    draft,
    music,
    background,
    snapshot: story,
  });
}

/** The newest video of this exact story version, finished or not. Quick drafts and full videos are kept apart. */
export async function videoOf(storySlug: string, storyVersion: number, draft: boolean) {
  const [row] = await db
    .select({ id: videos.id, finishedAt: videos.finishedAt })
    .from(videos)
    .where(and(eq(videos.storySlug, storySlug), eq(videos.storyVersion, storyVersion), eq(videos.draft, draft)))
    .orderBy(desc(videos.createdAt))
    .limit(1);
  return row ?? null;
}

/** Newest first, each with its finished parts. */
export async function listVideos() {
  const columns = {
    id: videos.id,
    storySlug: videos.storySlug,
    storyVersion: videos.storyVersion,
    title: videos.title,
    draft: videos.draft,
    background: videos.background,
    createdAt: videos.createdAt,
    finishedAt: videos.finishedAt,
    approvedAt: videos.approvedAt,
  };
  const [rows, made, sent] = await db.batch([
    db.select(columns).from(videos).orderBy(desc(videos.createdAt)),
    db.select().from(parts).orderBy(parts.number),
    db.select().from(posts),
  ]);
  const postsOf = (p: (typeof made)[number]) => sent.filter((s) => s.videoId === p.videoId && s.part === p.number);
  return rows.map((v) => ({
    ...v,
    parts: made.filter((p) => p.videoId === v.id).map((p) => ({ ...p, posts: postsOf(p) })),
  }));
}

export async function getVideo(id: string) {
  const [row] = await db.select().from(videos).where(eq(videos.id, id));
  if (!row) throw new PermanentError("That video no longer exists.");
  return { ...row, story: storySchema.parse(row.snapshot) };
}

export async function finishVideo(id: string, made: NewPart[]) {
  const [[video], [asked], { autoApprove }] = await Promise.all([
    db.select({ draft: videos.draft }).from(videos).where(eq(videos.id, id)),
    // Someone else's idea, which nobody has checked. It never goes to other channels by itself.
    db
      .select({ id: requests.id })
      .from(videos)
      .innerJoin(requests, or(eq(requests.videoId, videos.id), eq(requests.storySlug, videos.storySlug)))
      .where(eq(videos.id, id))
      .limit(1),
    readSettings(),
  ]);
  const finishedAt = new Date();
  await db.batch([
    db.delete(posts).where(eq(posts.videoId, id)),
    db.delete(parts).where(eq(parts.videoId, id)),
    db.insert(parts).values(made.map((p) => ({ videoId: id, ...p }))),
    db
      .update(videos)
      .set({ finishedAt, approvedAt: autoApprove && video && !video.draft && !asked ? finishedAt : null })
      .where(eq(videos.id, id)),
  ]);
}

/** Say whether a video can be posted. */
export async function approveVideo(id: string, approved: boolean) {
  const video = await getVideo(id);
  if (!video.finishedAt) throw new PermanentError("This video isn't finished yet.");
  if (approved && video.draft)
    throw new PermanentError(
      "Quick drafts are small and show layout guides, so they can't be posted. Make the full video first.",
    );
  if (!approved) {
    const posted = await db
      .select({ part: posts.part })
      .from(posts)
      .where(and(eq(posts.videoId, id), isNotNull(posts.postedAt)));
    if (posted.length) throw new PermanentError("Part of this video is marked as posted. Clear that first.");
  }
  await db
    .update(videos)
    .set({ approvedAt: approved ? (video.approvedAt ?? new Date()) : null })
    .where(eq(videos.id, id));
}

/** One part of an approved video. Anything that posts, or gets a video ready to post, must go through here. */
export async function approvedPart(id: string, number: number) {
  const video = await getVideo(id);
  if (!video.approvedAt) throw new PermanentError("Approve this video first.");
  const [part] = await db
    .select()
    .from(parts)
    .where(and(eq(parts.videoId, id), eq(parts.number, number)));
  if (!part) throw new PermanentError("That part no longer exists.");
  return part;
}

export async function saveCover(id: string, number: number, coverAt: number) {
  await approvedPart(id, number);
  await db
    .update(parts)
    .set({ coverAt })
    .where(and(eq(parts.videoId, id), eq(parts.number, number)));
}

export type PostChange = { caption?: string; posted?: boolean; url?: string };
export async function savePost(id: string, part: number, channel: ChannelId, { caption, posted, url }: PostChange) {
  await approvedPart(id, part);
  if (posted && !(await readSettings()).channels[channel].enabled)
    throw new PermanentError(`${channelOf(channel).name} is turned off in Settings.`);
  const change = {
    ...(caption === undefined ? {} : { caption: caption || null }),
    ...(posted === undefined ? {} : { postedAt: posted ? new Date() : null }),
    ...(url === undefined ? {} : { url: url || null }),
  };
  if (!Object.keys(change).length) return;
  await db
    .insert(posts)
    .values({ videoId: id, part, channel, ...change })
    .onConflictDoUpdate({ target: [posts.videoId, posts.part, posts.channel], set: change });
}

const onePost = (id: string, part: number, channel: ChannelId) =>
  and(eq(posts.videoId, id), eq(posts.part, part), eq(posts.channel, channel));
export const partsOf = (id: string) =>
  db.select({ number: parts.number }).from(parts).where(eq(parts.videoId, id)).orderBy(parts.number);
export async function readPost(id: string, part: number, channel: ChannelId) {
  const [row] = await db
    .select()
    .from(posts)
    .where(onePost(id, part, channel));
  return row ?? null;
}

/**
 * Mark a part as on its way to TikTok's drafts, and say when. Null means it already is, or was, so a
 * double click or a second approval can't send it twice; `again` allows it once it has arrived.
 */
export async function claimDraft(id: string, part: number, again: boolean) {
  await approvedPart(id, part);
  if (!(await readSettings()).channels.tiktok.enabled) throw new PermanentError("TikTok is turned off in Settings.");
  const change = { draftState: "waiting" as const, draftId: null, draftError: null, draftAt: new Date() };
  const free = again
    ? or(isNull(posts.draftState), inArray(posts.draftState, ["failed", "sent", "posted"]))
    : and(isNull(posts.postedAt), or(isNull(posts.draftState), eq(posts.draftState, "failed")));
  const rows = await db
    .insert(posts)
    .values({ videoId: id, part, channel: "tiktok", ...change })
    .onConflictDoUpdate({ target: [posts.videoId, posts.part, posts.channel], set: change, setWhere: free })
    .returning({ part: posts.part });
  return rows.length ? change.draftAt : null;
}
export const recordDraft = (
  id: string,
  part: number,
  change: Partial<Pick<typeof posts.$inferSelect, "draftState" | "draftId" | "draftError" | "postedAt">>,
) =>
  db
    .update(posts)
    .set(change)
    .where(onePost(id, part, "tiktok"));

/** Drafts from the last week that may still change. */
export const openDrafts = () =>
  db
    .select()
    .from(posts)
    .where(
      and(
        inArray(posts.draftState, ["waiting", "sending", "processing", "sent"]),
        gt(posts.draftAt, new Date(Date.now() - 7 * 86400_000)),
      ),
    );

export type Settings = {
  /** Approve finished videos without asking. Quick drafts never are. */
  autoApprove: boolean;
  channels: Record<ChannelId, ChannelConfig>;
  telegram: TelegramSettings;
  /** Behind every scene of stories made in the studio. Null for the usual one, or the writer's choice. */
  newBackground: string | null;
};
export type SettingsChange = {
  autoApprove?: boolean;
  telegram?: TelegramSettings;
  newBackground?: string | null;
  channels?: Partial<Record<ChannelId, ChannelConfig>>;
};

export async function readSettings(): Promise<Settings> {
  const saved = Object.fromEntries((await db.select().from(settings)).map((r) => [r.name, r.value]));
  const channel = (id: ChannelId): ChannelConfig =>
    channelConfigSchema.safeParse(saved[`channel.${id}`]).data ?? {
      enabled: id === "tiktok",
      hashtags: [],
      autoSend: false,
    };
  return {
    autoApprove: saved.autoApprove === true,
    newBackground: typeof saved.newBackground === "string" && saved.newBackground ? saved.newBackground : null,
    telegram:
      telegramSettingsSchema.safeParse(saved.telegram).data ??
      telegramSettingsSchema.parse({ paused: false, maxParts: 2 }),
    channels: Object.fromEntries(CHANNEL_IDS.map((id) => [id, channel(id)])) as Settings["channels"],
  };
}

export async function saveSettings({ autoApprove, telegram, newBackground, channels = {} }: SettingsChange) {
  const rows = [
    ...(autoApprove === undefined ? [] : [{ name: "autoApprove", value: autoApprove as unknown }]),
    ...(newBackground === undefined ? [] : [{ name: "newBackground", value: (newBackground ?? "") as unknown }]),
    ...(telegram ? [{ name: "telegram", value: telegram as unknown }] : []),
    ...Object.entries(channels).map(([id, config]) => ({ name: `channel.${id}`, value: config as unknown })),
  ];
  for (const row of rows)
    await db
      .insert(settings)
      .values(row)
      .onConflictDoUpdate({ target: settings.name, set: { value: row.value } });
}

/** What the login has to remember. Apart from the settings, so it never ends up in a page. */
export async function readLogin(): Promise<unknown> {
  const [row] = await db.select().from(settings).where(eq(settings.name, "login"));
  return row?.value ?? null;
}
export const saveLogin = (value: unknown) =>
  db.insert(settings).values({ name: "login", value }).onConflictDoUpdate({ target: settings.name, set: { value } });
export const forgetLogin = () => db.delete(settings).where(eq(settings.name, "login"));

export const deleteVideo = (id: string) =>
  db.batch([
    db.delete(posts).where(eq(posts.videoId, id)),
    db.delete(parts).where(eq(parts.videoId, id)),
    db.delete(videos).where(eq(videos.id, id)),
  ]);

/** Credit lines by file, such as "music/song.mp3". */
export async function readCredits(): Promise<Record<string, string>> {
  return Object.fromEntries((await db.select().from(assets)).map((a) => [`${a.kind}/${a.name}`, a.credit]));
}

export async function saveCredit(kind: "clips" | "music" | "sfx", name: string, credit: string) {
  if (!credit) await db.delete(assets).where(and(eq(assets.kind, kind), eq(assets.name, name)));
  else
    await db
      .insert(assets)
      .values({ kind, name, credit })
      .onConflictDoUpdate({ target: [assets.kind, assets.name], set: { credit } });
}
