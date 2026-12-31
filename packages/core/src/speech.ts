import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { env } from "./env";
import { PermanentError } from "./errors";
import { creditsFor, cutPieces, isPaid, type Line } from "./story";
import voices from "./kokoro.json" with { type: "json" };
import { charactersToWords, countWords, fitWords, wordMismatch, type Word } from "./words";

export type Voice = { id: string; name: string; description: string; sample: string | null };
/** `loudness` is in LUFS; null when it is too short to measure. `from` and `to` are where the sound starts and stops. */
type Sound = { loudness: number | null; from: number; to: number };
export type Speech = { file: string; duration: number; words: Word[] } & Sound;
type Generated = { audio: Buffer; words: Word[] };

const API = "https://api.elevenlabs.io";

function apiKey() {
  const key = env.ELEVENLABS_API_KEY;
  if (!key) throw new PermanentError("ELEVENLABS_API_KEY is not set. Add it to the .env file in the project folder.");
  return key;
}

/** Refused for lack of credits. */
class OutOfCredits extends PermanentError {
  constructor(
    needed: number,
    readonly left: number,
  ) {
    super(
      `Not enough ElevenLabs credits: this needs ${needed.toLocaleString("en")} and you have ${left.toLocaleString("en")} left. Choose a free Kokoro voice, or add credits on the ElevenLabs website.`,
    );
  }
}

async function request<T>(url: string, init?: RequestInit, minutes = 3) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(minutes * 60_000) });
  if (!res.ok) {
    const text = await res.text();
    const permission = /missing the permission (\w+)/.exec(text)?.[1];
    if (permission)
      throw new PermanentError(
        `Your ElevenLabs key doesn't have the "${permission}" permission. Turn it on for this key on the ElevenLabs website.`,
      );
    const [, left, needed] = /You have (\d+) credits remaining, while (\d+) credits are required/.exec(text) ?? [];
    if (needed) throw new OutOfCredits(Number(needed), Number(left));
    const message = `${new URL(url).host} answered ${res.status}: ${text.slice(0, 400)}`;
    // Rate limits, timeouts and server faults pass; other refusals won't.
    const temporary = res.status >= 500 || [408, 409, 425, 429].includes(res.status);
    throw temporary ? new Error(message) : new PermanentError(message);
  }
  return res.json() as Promise<T>;
}

const DAY = 86_400_000;
const creditsFile = (dir: string) => path.join(dir, "credits.json");
/** What ElevenLabs last said, less what was used since. Forgotten after a day, because credits renew. */
async function rememberedCredits(dir: string): Promise<number | null> {
  try {
    const { left, at } = JSON.parse(await readFile(creditsFile(dir), "utf8")) as { left: number; at: number };
    return Date.now() - at < DAY ? left : null;
  } catch {
    return null;
  }
}
async function rememberCredits(dir: string, left: number) {
  asked = null;
  await mkdir(dir, { recursive: true });
  await writeFile(creditsFile(dir), JSON.stringify({ left: Math.max(0, left), at: Date.now() }));
}

let asked: { at: number; left: Promise<number | null> } | null = null;
/** ElevenLabs credits left, or null when that isn't known. Seeing the balance needs the key's "user_read" permission. */
export async function creditsLeft(dir: string): Promise<number | null> {
  if (!env.ELEVENLABS_API_KEY) return null;
  if (!asked || Date.now() - asked.at > 60_000) {
    const balance = fetch(`${API}/v1/user/subscription`, {
      headers: { "xi-api-key": apiKey() },
      signal: AbortSignal.timeout(5000),
    })
      .then(async (r) => (r.ok ? ((await r.json()) as { character_count: number; character_limit: number }) : null))
      .then(
        (u) => (u ? Math.max(0, u.character_limit - u.character_count) : null),
        () => null,
      );
    asked = { at: Date.now(), left: balance };
  }
  return (await asked.left) ?? rememberedCredits(dir);
}

type ElevenVoice = {
  voice_id: string;
  name: string;
  description?: string | null;
  labels?: Record<string, string> | null;
  preview_url?: string | null;
};
export async function listVoices(): Promise<Voice[]> {
  const { voices } = await request<{ voices: ElevenVoice[] }>(`${API}/v1/voices`, {
    headers: { "xi-api-key": apiKey() },
  });
  return voices.map((v) => ({
    id: v.voice_id,
    name: v.name,
    description: v.description ?? Object.values(v.labels ?? {}).join(", "),
    sample: v.preview_url ?? null,
  }));
}

async function elevenlabs(text: string, voice: string, model: string, speed: number): Promise<Generated> {
  const body = await request<{
    audio_base64: string;
    alignment?: {
      characters: string[];
      character_start_times_seconds: number[];
      character_end_times_seconds: number[];
    } | null;
  }>(
    `${API}/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`,
    {
      method: "POST",
      headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
      body: JSON.stringify({ text, model_id: model, ...(speed === 1 ? {} : { voice_settings: { speed } }) }),
    },
    15,
  ).catch((e: Error) => {
    // No answer doesn't mean no charge, so this must never be tried again by itself.
    if (e instanceof TypeError || e.name === "TimeoutError")
      throw new PermanentError(
        "The connection to ElevenLabs was lost, and it may still have used credits. Look for the recording in your history on their website before you try again.",
      );
    throw e;
  });
  const a = body.alignment;
  if (!a) throw new PermanentError(`ElevenLabs returned no timings for model ${model}`);
  return {
    audio: Buffer.from(body.audio_base64, "base64"),
    words: charactersToWords(a.characters, a.character_start_times_seconds, a.character_end_times_seconds),
  };
}

async function kokoro(text: string, voice: string, speed: number): Promise<Generated> {
  if (!voices.some((v) => v.id === voice))
    throw new PermanentError(`There is no free voice called “${voice}”. Choose one from the voice list.`);
  const body = await request<{ wavBase64: string; words: Word[] }>(
    `${env.KOKORO_URL}/speech`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, voice, speed }),
      // A long story can take a minute or two, and may wait for another one first. Node gives up at 5 minutes anyway.
    },
    5,
  );
  return { audio: Buffer.from(body.wavBase64, "base64"), words: body.words };
}

async function audioDuration(file: string) {
  const args = ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file];
  return Number((await promisify(execFile)("ffprobe", args)).stdout);
}

async function listen(file: string, duration: number): Promise<Sound> {
  const { stderr } = await promisify(execFile)(
    "ffmpeg",
    ["-hide_banner", "-nostats", "-i", file, "-af", "silencedetect=n=-45dB:d=0.05,ebur128", "-f", "null", "-"],
    { maxBuffer: 100_000_000 },
  );
  const all = (pattern: RegExp) => [...stderr.matchAll(pattern)].map((m) => Number(m[1]));
  const loudness = all(/^\s+I:\s+(-?[\d.]+) LUFS/gm).at(-1) ?? NaN;
  const starts = all(/silence_start: (-?[\d.]+)/g);
  const ends = all(/silence_end: ([\d.]+)/g);
  const from = starts.length && starts[0]! <= 0.02 ? (ends[0] ?? 0) : 0;
  const quietAtEnd = starts.length > ends.length || (ends.at(-1) ?? 0) >= duration - 0.05;
  const to = quietAtEnd ? (starts.at(-1) ?? duration) : duration;
  return { loudness: loudness > -60 ? loudness : null, ...(to > from ? { from, to } : { from: 0, to: duration }) };
}

function locate(text: string, voice: string, cacheDir: string, speed: number) {
  const [provider, id] = voice.split(":") as [string, string];
  const paid = provider === "elevenlabs";
  const model = paid ? env.ELEVENLABS_MODEL : "kokoro";
  const hash = createHash("sha256")
    .update(JSON.stringify([text, voice, model, ...(speed === 1 ? [] : [speed])]))
    .digest("hex")
    .slice(0, 20);
  const meta = path.join(cacheDir, `${hash}.json`);
  const file = path.join(cacheDir, `${hash}.${paid ? "mp3" : "wav"}`);
  return { hash, id, paid, model, meta, file };
}

/** The same text, voice, model and speed always get the same id, which is how saved speech is found again. */
export const speechId = (text: string, voice: string, speed = 1) => locate(text, voice, "", speed).hash;

type Saved = {
  duration: number;
  words: Word[];
  text?: string;
  voice?: string;
  model?: string;
  speed?: number;
  madeAt?: number;
} & Partial<Sound>;
async function save(meta: string, saved: Saved) {
  const partial = `${meta}.${process.pid}.tmp`;
  await writeFile(partial, JSON.stringify(saved));
  await rename(partial, meta);
}

export type Voiceover = {
  id: string;
  file: string;
  paid: boolean;
  text: string;
  voice: string | null;
  speed: number;
  duration: number;
  size: number;
  madeAt: number;
};

/** Everything saved, newest first. */
export async function listVoiceovers(dir: string): Promise<Voiceover[]> {
  const names = await readdir(dir).catch(() => [] as string[]);
  const found = await Promise.all(
    names.map(async (file) => {
      const [, id, kind] = /^([0-9a-f]{20})\.(mp3|wav)$/.exec(file) ?? [];
      if (!id) return null;
      try {
        const [saved, info] = await Promise.all([
          readFile(path.join(dir, `${id}.json`), "utf8").then((t) => JSON.parse(t) as Saved),
          stat(path.join(dir, file)),
        ]);
        // Older ones didn't record these.
        return {
          id,
          file,
          paid: kind === "mp3",
          text: saved.text ?? saved.words.map((w) => w.text).join(" "),
          voice: saved.voice ?? null,
          speed: saved.speed ?? 1,
          duration: saved.duration,
          size: info.size,
          madeAt: saved.madeAt ?? info.mtimeMs,
        };
      } catch {
        return null; // Still being saved, or half deleted.
      }
    }),
  );
  return found.filter((v) => v !== null).sort((a, b) => b.madeAt - a.madeAt);
}

export async function deleteVoiceover(dir: string, id: string) {
  if (!/^[0-9a-f]{20}$/.test(id)) throw new PermanentError("That voiceover doesn't exist.");
  // The description goes first, so what's left is never taken for a whole one.
  for (const kind of ["json", "mp3", "wav"]) await rm(path.join(dir, `${id}.${kind}`), { force: true });
}

/** Speech that was already made for this text, voice and model, if any. */
export async function savedSpeech(text: string, voice: string, cacheDir: string, speed = 1): Promise<Speech | null> {
  const { paid, model, meta, file } = locate(text, voice, cacheDir, speed);
  try {
    const saved: Saved = JSON.parse(await readFile(meta, "utf8"));
    const { mtimeMs } = await stat(file);
    // Older ones didn't record these.
    const { loudness, from, to } = saved;
    const sound =
      loudness === undefined || from === undefined || to === undefined
        ? await listen(file, saved.duration)
        : { loudness, from, to };
    if (saved.text === undefined || from === undefined)
      await save(meta, { madeAt: mtimeMs, ...saved, ...sound, text, voice, model, speed });
    const speech: Speech = { file, duration: saved.duration, words: saved.words, ...sound };
    // Making a free one again fixes bad timing. A paid one is kept, so it never costs twice.
    return !paid && wordMismatch(text, speech.words) ? null : speech;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return null;
  }
}

/** What a line is made of: one recording of all of it, if there is one from before, or else its pieces. */
export async function linePieces({ text, scenes, voice, speed }: Line, cacheDir: string) {
  const pieces = cutPieces(scenes);
  const whole = pieces.length === 1 ? null : await savedSpeech(text, voice, cacheDir, speed);
  const texts = whole || pieces.length === 1 ? [text] : pieces;
  return Promise.all(
    texts.map(async (t) => ({
      text: t,
      id: speechId(t, voice, speed),
      speech: whole ?? (await savedSpeech(t, voice, cacheDir, speed)),
    })),
  );
}

/** Speak a line, making only the pieces that aren't saved yet. */
export async function speakLine(line: Line, cacheDir: string): Promise<Speech[]> {
  const done: Speech[] = [];
  for (const p of await linePieces(line, cacheDir)) {
    if (closing) throw new Error("The studio is restarting. What was made so far is saved.");
    done.push(p.speech ?? (await speak(p.text, line.voice, cacheDir, line.speed)));
  }
  return done;
}

/** Speak a text, reusing saved speech when there is some. */
export async function speak(text: string, voice: string, cacheDir: string, speed = 1): Promise<Speech> {
  const { meta } = locate(text, voice, cacheDir, speed);
  // Two requests for the same speech share the work, and the cost.
  const same = running.get(meta);
  if (same) return same;
  const work = (async () =>
    (await savedSpeech(text, voice, cacheDir, speed)) ?? generate(text, voice, cacheDir, speed))();
  running.set(meta, work);
  try {
    return await work;
  } finally {
    running.delete(meta);
  }
}
const running = new Map<string, Promise<Speech>>();
let closing = false;

/** Resolves once no speech is being made. Stopping sooner would lose a recording that's already paid for. */
export async function speechDone() {
  closing = true;
  while (running.size) await Promise.allSettled(running.values());
}

async function generate(text: string, voice: string, cacheDir: string, speed: number): Promise<Speech> {
  const { id, paid, model, meta, file } = locate(text, voice, cacheDir, speed);
  const { audio, words: timed } = paid
    ? await elevenlabs(text, id, model, speed).catch(async (e) => {
        if (e instanceof OutOfCredits) await rememberCredits(cacheDir, e.left);
        throw e;
      })
    : await kokoro(text, id, speed);
  const mismatch = paid ? null : wordMismatch(text, timed);
  if (mismatch) throw new PermanentError(mismatch);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, audio);
  const duration = await audioDuration(file);
  const words = paid ? fitWords(timed, duration) : timed;
  // Written last, so an interrupted run never leaves a half-saved entry.
  const sound = await listen(file, duration);
  const before = paid ? await rememberedCredits(cacheDir) : null;
  if (before !== null) await rememberCredits(cacheDir, before - creditsFor(text.length));
  else if (paid) asked = null;
  await save(meta, { duration, words, ...sound, text, voice, model, speed, madeAt: Date.now() });
  return { file, duration, words, ...sound };
}

export type SceneClip = { speech: Speech; start: number; end: number };
/**
 * One scene of a line, as the stretches of recording that hold it. They come from the pieces the whole story uses,
 * so nothing is made twice. Without `make`, `clips` is null when something is missing, and `letters` is what it would cost.
 */
export async function sceneSpeech(
  line: Line,
  scene: number,
  make: boolean,
  cacheDir: string,
): Promise<{ clips: SceneClip[] | null; letters: number }> {
  const from = countWords(line.scenes.slice(0, scene).join(" "));
  const to = from + countWords(line.scenes[scene]!);
  let at = 0;
  const needed = (await linePieces(line, cacheDir)).flatMap((piece) => {
    const start = at;
    at += countWords(piece.text);
    return from < at && to > start
      ? [{ piece, first: Math.max(from, start) - start, after: Math.min(to, at) - start }]
      : [];
  });
  const missing = needed.filter((n) => !n.piece.speech);
  if (missing.length && !make)
    return { clips: null, letters: isPaid(line.voice) ? missing.reduce((n, m) => n + m.piece.text.length, 0) : 0 };
  const clips: SceneClip[] = [];
  for (const { piece, first, after } of needed) {
    const speech = piece.speech ?? (await speak(piece.text, line.voice, cacheDir, line.speed));
    const mismatch = wordMismatch(piece.text, speech.words);
    if (mismatch) throw new PermanentError(mismatch);
    // Cut halfway through the pause on each side.
    const edge = (i: number) =>
      i === 0
        ? 0
        : i === speech.words.length
          ? speech.duration
          : (speech.words[i - 1]!.end + speech.words[i]!.start) / 2;
    clips.push({ speech, start: edge(first), end: edge(after) });
  }
  return { clips, letters: 0 };
}
