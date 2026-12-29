import { createHash } from "node:crypto";
import { createWriteStream, existsSync } from "node:fs";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { PermanentError, storySchema, type Speech, type Story, type Voice } from "@vd/core";
import kokoro from "@vd/core/kokoro.json" with { type: "json" };
import { listVoices, savedSpeech, speak } from "@vd/core/speech";
import {
  addStory, mediaDuration, readCredits, readyDir, removeRun, retryRun, ROOT, SPEECH_CACHE, status, workerCount, writeCredits,
} from "@vd/pipeline";
import { Hono, type Context } from "hono";
import { ZodError } from "zod";

if (existsSync(path.join(ROOT, ".env"))) process.loadEnvFile(path.join(ROOT, ".env"));
const PORT = Number(process.env.STUDIO_PORT ?? 4400);
const STORIES = path.join(ROOT, "stories");
const KINDS = { clips: /\.(mp4|webm|mov)$/i, music: /\.(mp3|m4a|wav|ogg)$/i };
type Kind = keyof typeof KINDS;

const KOKORO: Voice[] = kokoro.map((v) => ({ ...v, id: `kokoro:${v.id}`, sample: null }));

/** Single, plain path segments only, so nothing can reach outside its folder. */
function safe(name: string | undefined) {
  if (!name || name !== path.basename(name) || name.startsWith(".") || /[\\/\0#?%]/.test(name)) throw new PermanentError("That name can't be used.");
  return name;
}
function kindOf(c: Context): Kind {
  const kind = c.req.param("kind");
  if (kind !== "clips" && kind !== "music") throw new PermanentError("Unknown kind of file.");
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

const publicSpeech = (s: Speech | null) => s && { src: `/media/speech/${path.basename(s.file)}`, duration: s.duration, words: s.words };
const readStory = async (slug: string) => JSON.parse(await readFile(path.join(STORIES, `${slug}.json`), "utf8")) as Story;
async function writeStory(slug: string, body: unknown) {
  const story = storySchema.parse(body);
  const file = path.join(STORIES, `${slug}.json`);
  await writeFile(`${file}.tmp`, `${JSON.stringify(story, null, 2)}\n`);
  await rename(`${file}.tmp`, file);
  return story;
}
const slugs = async () => (await readdir(STORIES)).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));

const app = new Hono();

// The server is only for this computer. These checks stop other websites open in the
// same browser from using it.
app.use(async (c, next) => {
  const hosts = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  const origin = c.req.header("origin");
  if (!hosts.includes(c.req.header("host") ?? "") || (origin && !hosts.includes(origin.replace(/^http:\/\//, "")))) return c.text("Forbidden", 403);
  if (c.req.method !== "GET" && c.req.method !== "HEAD" && c.req.header("x-studio") !== "1") return c.text("Forbidden", 403);
  await next();
});
app.onError((e, c) => {
  if (!(e instanceof PermanentError)) console.error(e);
  if (e instanceof ZodError) return c.json({ error: e.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ") }, 400);
  const missing = (e as NodeJS.ErrnoException).code === "ENOENT";
  return c.json({ error: missing ? "That file no longer exists." : e.message }, missing ? 404 : e instanceof PermanentError ? 400 : 500);
});

app.get("/api/health", async (c) => {
  const speech = await fetch(`${process.env.KOKORO_URL ?? "http://127.0.0.1:8123"}/openapi.json`, { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
  const workers = await queue(workerCount()).catch(() => null);
  return c.json({ queue: workers !== null, worker: !!workers, speech, elevenlabs: !!process.env.ELEVENLABS_API_KEY });
});

app.get("/api/stories", async (c) => {
  const list = await Promise.all((await slugs()).map(async (slug) => {
    const [story, info] = await Promise.all([readStory(slug), stat(path.join(STORIES, `${slug}.json`))]);
    return { slug, title: story.title, scenes: story.scenes.length, changedAt: info.mtimeMs };
  }));
  return c.json(list.sort((a, b) => b.changedAt - a.changedAt));
});
app.post("/api/stories", async (c) => {
  const story = storySchema.parse(await c.req.json());
  const base = story.title.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "story";
  const taken = await slugs();
  let slug = base;
  for (let n = 2; taken.includes(slug); n++) slug = `${base}-${n}`;
  await writeStory(slug, story);
  return c.json({ slug });
});
app.get("/api/stories/:slug", async (c) => c.json(storySchema.parse(await readStory(safe(c.req.param("slug"))))));
app.put("/api/stories/:slug", async (c) => {
  const slug = safe(c.req.param("slug"));
  await stat(path.join(STORIES, `${slug}.json`));
  return c.json(await writeStory(slug, await c.req.json()));
});
app.delete("/api/stories/:slug", async (c) => {
  await rm(path.join(STORIES, `${safe(c.req.param("slug"))}.json`));
  return c.json({});
});

app.get("/api/voices", async (c) => {
  let elevenlabs: Voice[] = [];
  let problem: string | null = null;
  if (!process.env.ELEVENLABS_API_KEY) problem = "Add your ElevenLabs key to the .env file, then restart the studio, to use its voices.";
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
app.post("/api/speech", async (c) => {
  const { texts, voice, make } = await c.req.json<{ texts: string[]; voice: string; make: boolean }>();
  storySchema.shape.voice.parse(voice);
  const results: Speech[] = [];
  for (const text of texts) {
    const speech = make ? await speak(text, voice, SPEECH_CACHE) : await savedSpeech(text, voice, SPEECH_CACHE);
    if (!speech) return c.json(null);
    results.push(speech);
  }
  return c.json(results.map(publicSpeech));
});

app.get("/api/runs", async (c) => c.json(await queue(status())));
app.post("/api/runs", async (c) => {
  const { slug, options } = await c.req.json<{ slug: string; options?: { draft?: boolean; music?: boolean; background?: string | null } }>();
  const story = storySchema.parse(await readStory(safe(slug)));
  const { draft, music, background } = options ?? {};
  return c.json({ runId: await queue(addStory(slug, story, { draft: !!draft, music: music !== false, background: background || undefined })) });
});
app.post("/api/runs/:id/retry", async (c) => c.json(await queue(retryRun(safe(c.req.param("id"))))));
app.delete("/api/runs/:id", async (c) => {
  await queue(removeRun(safe(c.req.param("id"))));
  return c.json({});
});

const durations = new Map<string, number>();
app.get("/api/assets", async (c) => {
  const credits = await readCredits();
  const stories = await Promise.all((await slugs()).map(readStory));
  const list = async (kind: Kind) => {
    const dir = path.join(ROOT, "assets", kind);
    const names = (await readdir(dir)).filter((n) => KINDS[kind].test(n)).sort();
    return Promise.all(names.map(async (name) => {
      const info = await stat(path.join(dir, name));
      const key = `${kind}/${name}/${info.mtimeMs}`;
      if (!durations.has(key)) durations.set(key, await mediaDuration(path.join(dir, name)).catch(() => 0));
      const usedBy = stories.filter((s) => (kind === "music" ? s.music === name : s.background === name || s.scenes.some((x) => x.background === name))).map((s) => s.title);
      return { name, url: `/media/${kind}/${encodeURIComponent(name)}`, size: info.size, duration: durations.get(key)!, credit: credits[`${kind}/${name}`] ?? "", usedBy };
    }));
  };
  const [clips, music] = await Promise.all([list("clips"), list("music")]);
  return c.json({ clips, music });
});
app.put("/api/assets/:kind/:name", async (c) => {
  const kind = kindOf(c);
  const name = safe(c.req.param("name"));
  if (!KINDS[kind].test(name)) throw new PermanentError(kind === "clips" ? "Clips must be MP4, WebM or MOV files." : "Music must be MP3, M4A, WAV or OGG files.");
  const file = path.join(ROOT, "assets", kind, name);
  if (existsSync(file)) throw new PermanentError(`There is already a file called ${name}. Rename yours or delete the old one.`);
  if (!c.req.raw.body) throw new PermanentError("The file is empty.");
  const partial = path.join(path.dirname(file), `.${createHash("sha1").update(name + Date.now()).digest("hex")}${path.extname(name)}`);
  try {
    await pipeline(Readable.fromWeb(c.req.raw.body as any), createWriteStream(partial));
    const seconds = await mediaDuration(partial).catch(() => 0);
    if (!(seconds > 0)) throw new PermanentError(`${name} isn't a playable ${kind === "clips" ? "video" : "audio"} file.`);
    await rename(partial, file);
  } finally {
    await rm(partial, { force: true });
  }
  return c.json({});
});
app.post("/api/assets/:kind/:name/credit", async (c) => {
  const key = `${kindOf(c)}/${safe(c.req.param("name"))}`;
  const { credit } = await c.req.json<{ credit: string }>();
  const credits = await readCredits();
  if (credit.trim()) credits[key] = credit.trim();
  else delete credits[key];
  await writeCredits(credits);
  return c.json({});
});
app.delete("/api/assets/:kind/:name", async (c) => {
  const kind = kindOf(c);
  const name = safe(c.req.param("name"));
  await rm(path.join(ROOT, "assets", kind, name));
  const { [`${kind}/${name}`]: credit, ...rest } = await readCredits();
  if (credit) await writeCredits(rest);
  return c.json({});
});

const folder = (route: string, dir: string) =>
  app.use(`${route}/*`, serveStatic({ root: dir, rewriteRequestPath: (p) => p.slice(route.length) }));
folder("/media/speech", SPEECH_CACHE);
folder("/media/clips", path.join(ROOT, "assets/clips"));
folder("/media/music", path.join(ROOT, "assets/music"));
folder("/media/ready", path.dirname(readyDir("x")));
app.all("/api/*", (c) => c.json({ error: "Not found" }, 404));
app.all("/media/*", (c) => c.text("Not found", 404));
app.use("/*", serveStatic({ root: path.join(ROOT, "apps/studio/dist") }));

await mkdir(STORIES, { recursive: true });
await mkdir(SPEECH_CACHE, { recursive: true });
await mkdir(path.dirname(readyDir("x")), { recursive: true });
const server = serve({ fetch: app.fetch, port: PORT, hostname: "127.0.0.1" }, () => console.log(`listening on http://localhost:${PORT}`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => { server.close(); process.exit(0); });
