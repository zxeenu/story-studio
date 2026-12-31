import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import {
  BY_HAND,
  BUILT_IN_CLIPS,
  KNOWN_MUSIC,
  KNOWN_SOUNDS,
  nextEpisode,
  seriesPrompt,
  CHANNEL_IDS,
  channelConfigSchema,
  promptVoices,
  isPaid,
  PermanentError,
  storyJsonSchema,
  storyFields,
  storySchema,
  telegramSettingsSchema,
  AIS,
  aiSchema,
  MAX_PARTS,
  type DraftRules,
  type Speech,
  type Voice,
} from "@vd/core";
import { env } from "@vd/core/env";
import kokoro from "@vd/core/kokoro.json" with { type: "json" };
import {
  creditsLeft,
  deleteVoiceover,
  listVoiceovers,
  listVoices,
  linePieces,
  sceneSpeech,
  speakLine,
  speechDone,
} from "@vd/core/speech";
import {
  addStory,
  canWrite,
  aiKeys,
  aiTroubles,
  PICTURES,
  picturesReady,
  coverImage,
  disconnectTikTok,
  finishConnecting,
  mediaDuration,
  readyDir,
  remakeRun,
  removeRun,
  retryRun,
  ROOT,
  sendIfWanted,
  sendToTikTok,
  writerState,
  SPEECH_CACHE,
  startConnecting,
  status,
  tiktokAccount,
  workerCount,
} from "@vd/pipeline";
import {
  approvedPart,
  approveVideo,
  ChangedElsewhere,
  createStory,
  deleteStory,
  getStory,
  listEpisodes,
  listStories,
  listVersions,
  postVersion,
  readCredits,
  readLogin,
  saveLogin,
  readSettings,
  saveCover,
  saveCredit,
  savePost,
  saveSettings,
  saveStory,
  setPrivate,
  spokenVersions,
  storyFiles,
  useVersion,
} from "@vd/db";
import { backUp, backUpDaily, backupFolder, listBackups, restore } from "@vd/db/backups";
import { asText, exportStories, fileWith, storyFile } from "@vd/db/export";
import { ingestTexts } from "@vd/db/ingest";
import { prepareDatabase } from "@vd/db/migrate";
import { addPreset, changePreset, deletePreset, listPresets, presetsInUse } from "@vd/db/presets";
import {
  changeSaga,
  CONTEXT_LETTERS,
  createSaga,
  deleteSaga,
  getSaga,
  NAME_LETTERS,
  openSaga,
  removePrompt,
} from "@vd/db/sagas";
import { ANIMATED_NAMES } from "@vd/video";
import { Hono, type Context } from "hono";
import { canRemix, materialFor, remixIdea, type SagaMaterial, sagaStatus, whenSaga } from "./sagas";
import { retellIdea, retellMaterial } from "./remix";
import { listStyles, styleNamed } from "./styles";
import { addLogin, lockSchema } from "./auth";
import { backgroundsFor } from "./telegram_settings";
import { requestStatus, startRequests, stopRequests } from "./requests";
import { describePictures, pictureStatus, startDrawing } from "./pictures";
import { dropDraft, keepDraft, listDrafts, startDrafts } from "./drafts";
import { z, ZodError } from "zod";

const KINDS = { clips: /\.(mp4|webm|mov)$/i, music: /\.(mp3|m4a|wav|ogg)$/i, sfx: /\.(mp3|m4a|wav|ogg)$/i };
type Kind = keyof typeof KINDS;
/** How the story prompt describes the animated backgrounds. */
const LOOKS: Record<(typeof ANIMATED_NAMES)[number], string> = {
  starfield: "calm, dark blue and purple, good for most scenes",
  ice: "cold teal, for quiet, eerie or underwater moments",
  signal: "deep red, for danger and discovery",
  warp: "streaks of light rushing past, for sudden motion or a climax",
};

const KOKORO: Voice[] = kokoro.map((v) => ({ ...v, id: `kokoro:${v.id}`, sample: null }));

/** Single, plain path segments only, so nothing can reach outside its folder. */
function safe(name: string | undefined) {
  if (!name || name !== path.basename(name) || name.startsWith(".") || /[\\/\0#?%]/.test(name))
    throw new PermanentError("That name can't be used.");
  return name;
}
function kindOf(c: Context): Kind {
  const kind = c.req.param("kind");
  if (kind !== "clips" && kind !== "music" && kind !== "sfx") throw new PermanentError("Unknown kind of file.");
  return kind;
}

/** ioredis waits forever for a missing Redis; a web page shouldn't. */
function queue<T>(work: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("The job queue isn't answering. Check that Docker is running.")), 6000);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

const publicSpeech = (s: Speech) => ({
  src: `/media/speech/${path.basename(s.file)}`,
  duration: s.duration,
  words: s.words,
  loudness: s.loudness,
  from: s.from,
  to: s.to,
});

/** Why the last daily backup failed, if it did. */
let backupProblem: string | null = null;
async function daily() {
  try {
    await backUpDaily();
    backupProblem = null;
  } catch (e) {
    backupProblem = (e as Error).message;
    console.error("The daily backup failed:", e);
  }
}

const app = new Hono();

// The server is only for this computer. These checks stop other websites open in the
// same browser from using it.
app.use(async (c, next) => {
  const hosts = [`localhost:${env.STUDIO_PORT}`, `127.0.0.1:${env.STUDIO_PORT}`];
  const origin = c.req.header("origin");
  if (!hosts.includes(c.req.header("host") ?? "") || (origin && !hosts.includes(origin.replace(/^http:\/\//, ""))))
    return c.text("Forbidden", 403);
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("x-studio") !== "1")
    return c.text("Forbidden", 403);
  await next();
});
app.onError((e, c) => {
  if (!(e instanceof PermanentError)) console.error(e);
  if (e instanceof ZodError)
    return c.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  if (e instanceof ChangedElsewhere) return c.json({ error: e.message }, 409);
  const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
  return c.json(
    { error: missing ? "That file no longer exists." : e.message },
    missing ? 404 : e instanceof PermanentError ? 400 : 500,
  );
});

addLogin(
  app,
  {
    read: async () => lockSchema.nullable().parse(await readLogin()),
    write: async (lock) => void (await saveLogin(lock)),
  },
  env.GUEST_MODE,
);

const paidVoices = async () => ({
  elevenlabs: !!env.ELEVENLABS_API_KEY,
  credits: await creditsLeft(SPEECH_CACHE),
});
app.get("/api/health", async (c) => {
  const speech = await fetch(`${env.KOKORO_URL}/openapi.json`, {
    signal: AbortSignal.timeout(1500),
  }).then(
    (r) => r.ok,
    () => false,
  );
  const workers = await queue(workerCount()).catch(() => null);
  return c.json({ queue: workers !== null, worker: !!workers, speech, ...(await paidVoices()) });
});

app.get("/api/stories", async (c) => c.json(await listStories()));
app.post("/api/stories", async (c) =>
  c.json({ slug: await createStory(storySchema.parse(await c.req.json()), c.req.query("private") === "1") }),
);
/** Start the next episode of a story's series, with the newest episode's cast and look. */
app.post("/api/stories/:slug/episode", async (c) => {
  const slug = c.req.param("slug");
  const { story, version } = await getStory(slug);
  if (!story.series) throw new PermanentError("This story isn't part of a series.");
  const episodes = await listEpisodes(story.series.name);
  const last = episodes.at(-1);
  if (!last) throw new PermanentError(`Version ${version} of this story isn't part of a series.`);
  return c.json({
    slug: await createStory(
      nextEpisode(last.content, last.content.series!.episode + 1),
      episodes.some((e) => e.private),
    ),
  });
});
/** Has the story written again as another kind. Keeping that draft makes it the story's next version. */
app.post("/api/stories/:slug/remix", async (c) => {
  const { style: id, ai } = z.object({ style: z.string(), ai: aiSchema.default("local") }).parse(await c.req.json());
  const slug = c.req.param("slug");
  const [{ story }, style] = await Promise.all([getStory(slug), styleNamed(id)]);
  if (!(await canWrite(ai))) throw new PermanentError("The story writer isn't ready.");
  const material = retellMaterial(story, style);
  startDrafts(
    retellIdea(story, style),
    null,
    1,
    ai,
    async () => {
      const prompt = await promptFor(undefined, undefined, false, material);
      return { ...prompt, rules: { ...prompt.rules, maxParts: Math.min(material.parts, MAX_PARTS) } };
    },
    { slug, title: story.title },
  );
  return c.json({});
});
app.get("/api/stories/:slug", async (c) => c.json(await getStory(c.req.param("slug"))));
app.get("/api/stories/:slug/versions", async (c) => c.json(await listVersions(c.req.param("slug"))));
app.post("/api/stories/:slug/versions", async (c) => {
  const { story, base } = await c.req.json<{ story: unknown; base: number }>();
  return c.json({ version: await postVersion(c.req.param("slug"), storyJsonSchema.parse(story), Number(base)) });
});
app.post("/api/stories/:slug/private", async (c) => {
  const value = z.object({ private: z.boolean() }).parse(await c.req.json()).private;
  await setPrivate(c.req.param("slug"), value);
  return c.json({ file: value ? await fileWith(c.req.param("slug")) : null });
});
app.post("/api/stories/:slug/version", async (c) => {
  const { version } = await c.req.json<{ version: number }>();
  await useVersion(c.req.param("slug"), Number(version));
  return c.json({});
});
app.put("/api/stories/:slug", async (c) => {
  const { story, version } = await c.req.json<{ story: unknown; version: number }>();
  return c.json({ version: await saveStory(c.req.param("slug"), storySchema.parse(story), Number(version)) });
});
app.delete("/api/stories/:slug", async (c) => {
  await deleteStory(c.req.param("slug"));
  return c.json({});
});

/** Files for the prompt, with the ones it can describe first. */
const listed = (files: string[], known: Record<string, string>, other: string) =>
  [...Object.keys(known).filter((n) => files.includes(n)), ...files.filter((n) => !known[n])].map(
    (n) => `- \`${n}\`: ${known[n] ?? other}`,
  );
/** The story prompt with everything filled in but the idea, and the same choices as lists. */
async function promptFor(
  name: string | undefined,
  styleId: string | undefined,
  freeVoices = false,
  saga?: SagaMaterial,
) {
  const files = async (kind: Kind) =>
    (await readdir(path.join(ROOT, "assets", kind))).filter((n) => KINDS[kind].test(n) && !BY_HAND.includes(n)).sort();
  const [text, allClips, music, sounds, { telegram, newBackground }, presets] = await Promise.all([
    readFile(path.join(ROOT, "prompts/story.md"), "utf8"),
    files("clips"),
    files("music"),
    files("sfx"),
    readSettings(),
    listPresets(),
  ]);
  // A clip picked for Telegram may be a joke, or not licensed for posting, so it stays out of other stories.
  const clips = allClips.filter((n) => n in BUILT_IN_CLIPS || n !== telegram.background);
  const style = saga?.style ?? (await styleNamed(styleId));
  const episodes = name ? await listEpisodes(name) : [];
  const { note, speed, choices, ...voices } = promptVoices(
    freeVoices ? { elevenlabs: false, credits: null } : await paidVoices(),
  );
  const fill: Record<string, string> = {
    ...voices,
    who: style.who,
    plan: style.plan,
    telling: style.telling,
    speed: String(speed),
    voices: KOKORO.map((v) => `- \`${v.id}\`: ${v.name}. ${v.description}`).join("\n"),
    backgrounds: [
      ...listed(clips, BUILT_IN_CLIPS, "a video clip"),
      ...Object.entries(LOOKS).map(([name, about]) => `- \`${name}\`: ${about}`),
    ].join("\n"),
    sounds: listed(sounds, KNOWN_SOUNDS, "a sound effect").join("\n") || "There are none yet, so leave `sound` out.",
    series: saga?.section ?? (episodes.length ? seriesPrompt(episodes.map((e) => e.content)) : ""),
    // The placeholder is only there to try things out with.
    music:
      listed(
        music.filter((n) => !n.startsWith("placeholder-")),
        KNOWN_MUSIC,
        "a music track",
      ).join("\n") || "There is none yet, so leave `music` out.",
  };
  const last = episodes.at(-1)?.content;
  const rules: DraftRules = {
    narrators: choices,
    presets: presets.filter((p) => !freeVoices || !isPaid(p.voice)),
    voices: [...new Set([voices.man, ...KOKORO.map((v) => v.id)])],
    backgrounds: [...clips, ...Object.keys(LOOKS)],
    sounds,
    music: music.filter((n) => !n.startsWith("placeholder-")),
    ...(last ? { fixed: nextEpisode(last, last.series!.episode + 1) } : saga?.fixed ? { fixed: saga.fixed } : {}),
  };
  return {
    // A remix has rules of its own.
    text: whenSaga(text, !!saga?.episode).replace(/\{\{(\w+)\}\}/g, (all, name) => fill[name] ?? all),
    note,
    rules,
    opening: style.opening,
    reminder: [style.reminder, saga?.reminder].filter(Boolean).join("\n\n"),
    // What friends say to each other stays out of git.
    private: !!saga || episodes.some((e) => e.private),
    // A series keeps its own.
    background: last || saga?.fixed?.background ? null : newBackground,
  };
}
app.get("/api/prompt", async (c) => {
  const { text, note } = await promptFor(c.req.query("series"), c.req.query("style"));
  return c.json({ text, note });
});

app.get("/api/styles", async (c) =>
  c.json((await listStyles()).map(({ id, name, description, surprise }) => ({ id, name, description, surprise }))),
);

const storyIn = async (c: Context) => z.object({ story: storySchema }).parse(await c.req.json()).story;
const describeInput = z.object({ story: storySchema, ai: aiSchema.default("local") });
app.post("/api/pictures", async (c) => c.json(pictureStatus(await storyIn(c))));
app.post("/api/pictures/describe", async (c) => {
  const { story, ai } = describeInput.parse(await c.req.json());
  return c.json(await describePictures(story, ai));
});
app.post("/api/pictures/draw", async (c) => {
  startDrawing(await storyIn(c));
  return c.json({});
});

app.get("/api/requests", async (c) => c.json(await requestStatus()));

app.get("/api/sagas", async (c) => c.json(await sagaStatus()));
const sagaName = z.string().trim().min(1, "Give it a name.").max(NAME_LETTERS);
const sagaContext = z.string().trim().max(CONTEXT_LETTERS);
app.post("/api/sagas", async (c) => {
  const saga = z
    .strictObject({ chatId: z.number().int(), name: sagaName, context: sagaContext })
    .parse(await c.req.json());
  const { chats } = await sagaStatus();
  const chat = chats.find((x) => x.id === saga.chatId);
  if (!chat) throw new PermanentError("Nobody has asked for a story in that chat yet.");
  const { id } = await createSaga({ ...saga, chatTitle: chat.title });
  return c.json({ id });
});
app.post("/api/sagas/:id", async (c) => {
  await changeSaga(
    c.req.param("id"),
    z.strictObject({ name: sagaName, context: sagaContext }).parse(await c.req.json()),
  );
  return c.json({});
});
app.post("/api/sagas/:id/open", async (c) => {
  await openSaga(c.req.param("id"));
  return c.json({});
});
/** Has a remix written as a draft, to look at before anyone else does. */
app.post("/api/sagas/:id/remix", async (c) => {
  const { telegram } = await readSettings();
  const saga = await getSaga(c.req.param("id"));
  if (!saga || !canRemix(saga))
    throw new PermanentError("There's nothing to remix yet. A saga needs at least two episodes.");
  if (!(await canWrite(telegram.ai))) throw new PermanentError("The story writer isn't ready.");
  startDrafts(remixIdea(saga), null, 1, telegram.ai, async () => {
    const prompt = await promptFor(undefined, undefined, true, await materialFor(saga, true));
    const { maxParts, maxSeconds, background } = telegram;
    return { ...prompt, background, rules: { ...prompt.rules, maxParts, maxSeconds } };
  });
  return c.json({});
});
app.delete("/api/sagas/:id", async (c) => {
  await deleteSaga(c.req.param("id"));
  return c.json({});
});
app.delete("/api/sagas/:id/prompts/:prompt", async (c) => {
  await removePrompt(c.req.param("prompt"));
  return c.json({});
});

app.get("/api/drafts", async (c) =>
  c.json({ writer: await writerState(), keys: aiKeys(), troubles: aiTroubles(), drafts: listDrafts() }),
);
app.post("/api/drafts", async (c) => {
  const { idea, series, style, count, ai } = z
    .object({
      idea: z.string().trim().min(1).max(4000),
      series: z.string().nullable(),
      style: z.string(),
      count: z.number().int().min(1).max(3),
      ai: aiSchema.default("local"),
    })
    .parse(await c.req.json());
  if (!(await canWrite(ai))) throw new PermanentError("The story writer isn't ready.");
  startDrafts(idea, series, count, ai, () => promptFor(series ?? undefined, style));
  return c.json({});
});
app.post("/api/drafts/:id/keep", async (c) =>
  c.json({
    slug: await keepDraft(c.req.param("id"), async (story, isPrivate, remixOf) => {
      if (!remixOf) return createStory(story, isPrivate);
      const { version } = await getStory(remixOf.slug);
      await postVersion(remixOf.slug, story, version);
      return remixOf.slug;
    }),
  }),
);
app.delete("/api/drafts/:id", (c) => {
  dropDraft(c.req.param("id"));
  return c.json({});
});
app.post("/api/ingest", async (c) => {
  const { texts, into } = z
    .object({ texts: z.array(z.object({ name: z.string(), text: z.string() })).min(1), into: z.string().optional() })
    .parse(await c.req.json());
  return c.json(await ingestTexts(texts, into));
});

app.post("/api/export", async (c) => c.json(await exportStories()));
app.get("/api/stories/:slug/file", async (c) => {
  const { content } = await storyFile(c.req.param("slug"));
  return c.body(asText(content), 200, {
    "content-type": "application/json",
    "content-disposition": `attachment; filename="${content.slug}.json"`,
  });
});

app.get("/api/backups", async (c) =>
  c.json({ folder: backupFolder, backups: await listBackups(), problem: backupProblem }),
);
app.post("/api/backups", async (c) => c.json({ name: await backUp("manual") }));
app.post("/api/backups/:name/restore", async (c) => {
  await prepareDatabase(await restore(safe(c.req.param("name"))));
  return c.json({});
});

const presetInput = z.strictObject({
  name: z.string().trim().min(1, "Give it a name.").max(40),
  voice: storyFields.voice,
  speed: z.number().min(0.7).max(1.2).nullable(),
});
app.get("/api/presets", async (c) => c.json(await presetsInUse()));
app.post("/api/presets", async (c) => {
  await addPreset(presetInput.parse(await c.req.json()));
  return c.json({});
});
app.put("/api/presets/:name", async (c) =>
  c.json({ changed: await changePreset(c.req.param("name"), presetInput.parse(await c.req.json())) }),
);
app.delete("/api/presets/:name", async (c) => {
  await deletePreset(c.req.param("name"));
  return c.json({});
});

app.get("/api/voices", async (c) => {
  let elevenlabs: Voice[] = [];
  let problem: string | null = null;
  if (!env.ELEVENLABS_API_KEY)
    problem = "Add your ElevenLabs key to the .env file, then restart the studio, to use its voices.";
  else {
    try {
      elevenlabs = (await listVoices()).map((v) => ({ ...v, id: `elevenlabs:${v.id}` }));
    } catch (e) {
      problem = (e as Error).message;
    }
  }
  return c.json({ elevenlabs, kokoro: KOKORO, problem });
});
/** With make: false, only returns speech that already exists, so it never costs anything. */
const spokenLine = z.object({
  text: z.string().min(1),
  scenes: z.array(z.string().min(1)).min(1),
  voice: storyFields.voice,
  speed: storyFields.speed,
});
app.post("/api/speech", async (c) => {
  const { lines, make } = z.object({ lines: z.array(spokenLine), make: z.boolean() }).parse(await c.req.json());
  const speech: Speech[][] = [];
  if (make) for (const l of lines) speech.push(await speakLine(l, SPEECH_CACHE));
  else {
    const found = await Promise.all(
      lines.map(async (l) => ({ paid: isPaid(l.voice), pieces: await linePieces(l, SPEECH_CACHE) })),
    );
    const missing = found.flatMap(({ paid, pieces }) =>
      pieces.filter((p) => !p.speech).map((p) => ({ paid, letters: p.text.length })),
    );
    if (missing.length)
      return c.json({ speech: null, letters: missing.reduce((n, m) => n + (m.paid ? m.letters : 0), 0) });
    speech.push(...found.map((f) => f.pieces.map((p) => p.speech!)));
  }
  return c.json({ speech: speech.map((l) => l.map(publicSpeech)), letters: 0 });
});
app.post("/api/speech/scene", async (c) => {
  const { line, scene, make } = z
    .object({ line: spokenLine, scene: z.number().int().min(0), make: z.boolean() })
    .refine((x) => x.scene < x.line.scenes.length, "there is no such scene")
    .parse(await c.req.json());
  const { clips, letters } = await sceneSpeech(line, scene, make, SPEECH_CACHE);
  return c.json({
    clips: clips?.map((x) => ({ src: publicSpeech(x.speech).src, start: x.start, end: x.end })) ?? null,
    letters,
  });
});
app.get("/api/voiceovers", async (c) => {
  const users = new Map<string, Set<string>>();
  for (const { title, current, lines } of await spokenVersions()) {
    for (const line of lines) {
      // Reading them also fills in what older voiceovers didn't record.
      for (const { id, speech } of await linePieces(line, SPEECH_CACHE))
        if (speech && current) users.set(id, (users.get(id) ?? new Set()).add(title));
    }
  }
  return c.json(
    (await listVoiceovers(SPEECH_CACHE)).map((v) => ({
      ...v,
      url: `/media/speech/${v.file}`,
      usedBy: [...(users.get(v.id) ?? [])],
    })),
  );
});
app.delete("/api/voiceovers/:id", async (c) => {
  if ((await queue(status())).some((r) => r.state === "queued" || r.state === "working"))
    throw new PermanentError("A video is being made and may need it. Try again when it's finished.");
  await deleteVoiceover(SPEECH_CACHE, c.req.param("id"));
  return c.json({});
});

app.get("/api/runs", async (c) => c.json(await queue(status())));
app.post("/api/runs", async (c) => {
  const { slug, options, again } = await c.req.json<{
    slug: string;
    options?: { draft?: boolean; music?: boolean; background?: string | null };
    again?: boolean;
  }>();
  const { story, version } = await getStory(slug);
  const { draft, music, background } = options ?? {};
  return c.json({
    runId: await queue(
      addStory(
        slug,
        version,
        story,
        { draft: !!draft, music: music !== false, background: background || undefined },
        again === true,
      ),
    ),
  });
});
app.post("/api/runs/:id/retry", async (c) => c.json(await queue(retryRun(safe(c.req.param("id"))))));
app.post("/api/runs/:id/remake", async (c) => {
  const { background } = await c.req.json<{ background: string }>();
  if (!ANIMATED_NAMES.includes(background) && !existsSync(path.join(ROOT, "assets/clips", safe(background))))
    throw new PermanentError("That background no longer exists.");
  return c.json({ runId: await queue(remakeRun(safe(c.req.param("id")), background)) });
});
app.post("/api/runs/:id/approve", async (c) => {
  const { approved } = z.object({ approved: z.boolean() }).parse(await c.req.json());
  const id = safe(c.req.param("id"));
  await approveVideo(id, approved);
  // The approval stands even if sending can't start.
  const problem = approved
    ? await queue(sendIfWanted(id)).then(
        () => null,
        (e: Error) => e.message,
      )
    : null;
  return c.json({ problem });
});
app.post("/api/runs/:id/parts/:number/draft", async (c) => {
  const { again } = z.object({ again: z.boolean().default(false) }).parse(await c.req.json());
  return c.json({ sent: await queue(sendToTikTok(safe(c.req.param("id")), Number(c.req.param("number")), again)) });
});

app.get("/api/tiktok", async (c) => c.json(await tiktokAccount()));
app.post("/api/tiktok/connect", async (c) => {
  const { port } = z.object({ port: z.number().int().min(1).max(65535) }).parse(await c.req.json());
  return c.json({ url: startConnecting(port) });
});
/** TikTok sends the browser back here. `state` proves the connection was started from this studio. */
app.get("/api/tiktok/callback/", async (c) => {
  const { state, code, error } = c.req.query();
  try {
    await finishConnecting({ state, code, error });
    return c.redirect("/#/settings");
  } catch (e) {
    const text = (e as Error).message.replace(/[&<>"]/g, (x) => `&#${x.charCodeAt(0)};`);
    return c.html(
      `<!doctype html><meta charset="utf-8"><title>TikTok wasn't connected</title><body style="font:18px/1.5 system-ui;max-width:36rem;margin:15vh auto;padding:0 1rem"><h1>TikTok wasn't connected</h1><p>${text}</p><p><a href="/#/settings">Back to Settings</a></p>`,
      400,
    );
  }
});
app.delete("/api/tiktok", async (c) => {
  await disconnectTikTok();
  return c.json({});
});
app.post("/api/runs/:id/parts/:number/cover", async (c) => {
  const { at } = z.object({ at: z.number().min(0) }).parse(await c.req.json());
  await saveCover(safe(c.req.param("id")), Number(c.req.param("number")), at);
  return c.json({});
});
const channelId = z.enum(CHANNEL_IDS);
const postChange = z.strictObject({
  caption: z.string().trim().max(20_000).optional(),
  posted: z.boolean().optional(),
  url: z.string().trim().optional(),
});
app.post("/api/runs/:id/parts/:number/posts/:channel", async (c) => {
  const change = postChange.parse(await c.req.json());
  if (change.url && !z.url({ protocol: /^https?$/ }).safeParse(change.url).success)
    throw new PermanentError("The link has to be a full address, starting with https://");
  await savePost(
    safe(c.req.param("id")),
    Number(c.req.param("number")),
    channelId.parse(c.req.param("channel")),
    change,
  );
  return c.json({});
});
/** The cover for a part, or with ?at=, the picture at another moment. */
app.get("/api/runs/:id/parts/:number/cover.jpg", async (c) => {
  const id = safe(c.req.param("id"));
  const part = await approvedPart(id, Number(c.req.param("number")));
  const at = Number(c.req.query("at") ?? part.coverAt ?? 1);
  const image = await coverImage(id, part.file, Math.min(Number.isFinite(at) ? at : 1, part.duration - 0.1));
  return c.body(new Uint8Array(image), 200, { "content-type": "image/jpeg" });
});
app.delete("/api/runs/:id", async (c) => {
  await queue(removeRun(safe(c.req.param("id"))));
  return c.json({});
});

app.get("/api/settings", async (c) => c.json(await readSettings()));
app.put("/api/settings", async (c) => {
  await saveSettings(
    z
      .strictObject({
        autoApprove: z.boolean().optional(),
        newBackground: z.string().min(1).nullable().optional(),
        telegram: telegramSettingsSchema.optional(),
        channels: z.partialRecord(channelId, channelConfigSchema).optional(),
      })
      .parse(await c.req.json()),
  );
  return c.json(await readSettings());
});

const durations = new Map<string, number>();
app.get("/api/assets", async (c) => {
  const credits = await readCredits();
  const stories = await storyFiles();
  const list = async (kind: Kind) => {
    const dir = path.join(ROOT, "assets", kind);
    const names = (await readdir(dir)).filter((n) => KINDS[kind].test(n)).sort();
    return Promise.all(
      names.map(async (name) => {
        const info = await stat(path.join(dir, name));
        const key = `${kind}/${name}/${info.mtimeMs}`;
        if (!durations.has(key)) durations.set(key, await mediaDuration(path.join(dir, name)).catch(() => 0));
        const usedBy = stories
          .filter((s) =>
            kind === "music" ? s.music === name : kind === "sfx" ? s.sounds.has(name) : s.clips.has(name),
          )
          .map((s) => s.title);
        return {
          name,
          url: `/media/${kind}/${encodeURIComponent(name)}`,
          size: info.size,
          duration: durations.get(key)!,
          credit: credits[`${kind}/${name}`] ?? "",
          usedBy,
        };
      }),
    );
  };
  const [clips, music, sfx] = await Promise.all([list("clips"), list("music"), list("sfx")]);
  return c.json({ clips, music, sfx, pictures: picturesReady() });
});
app.put("/api/assets/:kind/:name", async (c) => {
  const kind = kindOf(c);
  const name = safe(c.req.param("name"));
  if (!KINDS[kind].test(name))
    throw new PermanentError(
      kind === "clips"
        ? "Clips must be MP4, WebM or MOV files."
        : "Music and sounds must be MP3, M4A, WAV or OGG files.",
    );
  const file = path.join(ROOT, "assets", kind, name);
  if (existsSync(file))
    throw new PermanentError(`There is already a file called ${name}. Rename yours or delete the old one.`);
  if (!c.req.raw.body) throw new PermanentError("The file is empty.");
  const partial = path.join(
    path.dirname(file),
    `.${createHash("sha1")
      .update(name + Date.now())
      .digest("hex")}${path.extname(name)}`,
  );
  try {
    await pipeline(Readable.fromWeb(c.req.raw.body as ReadableStream), createWriteStream(partial));
    const seconds = await mediaDuration(partial).catch(() => 0);
    if (!(seconds > 0))
      throw new PermanentError(`${name} isn't a playable ${kind === "clips" ? "video" : "audio"} file.`);
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
  return c.json({});
});
app.post("/api/assets/:kind/:name/credit", async (c) => {
  const { credit } = await c.req.json<{ credit: string }>();
  await saveCredit(kindOf(c), safe(c.req.param("name")), credit.trim());
  return c.json({});
});
app.delete("/api/assets/:kind/:name", async (c) => {
  const kind = kindOf(c);
  const name = safe(c.req.param("name"));
  await rm(path.join(ROOT, "assets", kind, name));
  await saveCredit(kind, name, "");
  return c.json({});
});

const folder = (route: string, dir: string) =>
  app.use(`${route}/*`, serveStatic({ root: dir, rewriteRequestPath: (p) => p.slice(route.length) }));
folder("/media/speech", SPEECH_CACHE);
folder("/media/pictures", PICTURES);
folder("/media/clips", path.join(ROOT, "assets/clips"));
folder("/media/music", path.join(ROOT, "assets/music"));
folder("/media/sfx", path.join(ROOT, "assets/sfx"));
folder("/media/ready", path.dirname(readyDir("x")));
app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));
app.all("/media/*", (c) => c.text("Not found", 404));
app.use("/*", serveStatic({ root: path.join(ROOT, "apps/studio/dist") }));

await mkdir(SPEECH_CACHE, { recursive: true });
await mkdir(path.dirname(readyDir("x")), { recursive: true });
const server = serve({ fetch: app.fetch, port: env.STUDIO_PORT, hostname: "127.0.0.1" }, () =>
  console.log(
    `listening on http://localhost:${env.STUDIO_PORT}${env.GUEST_MODE ? ", in guest mode: no password is asked" : ""}`,
  ),
);
// Also when the studio stays on overnight.
void daily();
setInterval(daily, 3_600_000).unref();
startRequests(
  async (saga, style) => promptFor(undefined, style ?? (await readSettings()).telegram.style, true, saga),
  async () => {
    const [kinds, files] = await Promise.all([listStyles(), readdir(path.join(ROOT, "assets/clips"))]);
    const keys = aiKeys();
    return {
      kinds,
      backgrounds: backgroundsFor(files.filter((n) => KINDS.clips.test(n)).sort(), ANIMATED_NAMES, picturesReady()),
      narrators: KOKORO,
      canUse: (ai) => AIS[ai].maker === null || keys[AIS[ai].maker],
    };
  },
);
for (const signal of ["SIGINT", "SIGTERM"] as const)
  process.once(signal, () => {
    server.close();
    for (const d of listDrafts()) dropDraft(d.id);
    stopRequests();
    void speechDone().then(() => process.exit(0));
  });
