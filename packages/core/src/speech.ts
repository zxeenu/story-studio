import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { PermanentError } from "./errors";
import { charactersToWords, type Word } from "./words";

export type Voice = { id: string; name: string; description: string; sample: string | null };
export type Speech = { file: string; duration: number; words: Word[] };
type Generated = { audio: Buffer; words: Word[] };

const API = "https://api.elevenlabs.io";

function apiKey() {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new PermanentError("ELEVENLABS_API_KEY is not set. Add it to the .env file in the project folder.");
  return key;
}

async function request(url: string, init?: RequestInit) {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) {
    const message = `${new URL(url).host} answered ${res.status}: ${(await res.text()).slice(0, 400)}`;
    // Rate limits, timeouts and server faults pass; other refusals won't.
    const temporary = res.status >= 500 || [408, 409, 425, 429].includes(res.status);
    throw temporary ? new Error(message) : new PermanentError(message);
  }
  return res.json() as Promise<any>;
}

export async function listVoices(): Promise<Voice[]> {
  const { voices } = await request(`${API}/v1/voices`, { headers: { "xi-api-key": apiKey() } });
  return voices.map((v: any) => ({
    id: v.voice_id,
    name: v.name,
    description: v.description ?? Object.values(v.labels ?? {}).join(", "),
    sample: v.preview_url ?? null,
  }));
}

async function elevenlabs(text: string, voice: string, model: string): Promise<Generated> {
  const body = await request(`${API}/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": apiKey(), "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: model }),
  });
  const a = body.alignment;
  if (!a) throw new Error(`ElevenLabs returned no timings for model ${model}`);
  return {
    audio: Buffer.from(body.audio_base64, "base64"),
    words: charactersToWords(a.characters, a.character_start_times_seconds, a.character_end_times_seconds),
  };
}

async function kokoro(text: string, voice: string): Promise<Generated> {
  const url = process.env.KOKORO_URL ?? "http://127.0.0.1:8123";
  const body = await request(`${url}/speech`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, voice }),
  });
  return { audio: Buffer.from(body.wavBase64, "base64"), words: body.words };
}

async function audioDuration(file: string) {
  const args = ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file];
  return Number((await promisify(execFile)("ffprobe", args)).stdout);
}

function locate(text: string, voice: string, cacheDir: string) {
  const [provider, id] = voice.split(":") as [string, string];
  const paid = provider === "elevenlabs";
  const model = paid ? (process.env.ELEVENLABS_MODEL ?? "eleven_v4") : "kokoro";
  const hash = createHash("sha256").update(JSON.stringify([text, voice, model])).digest("hex").slice(0, 20);
  const meta = path.join(cacheDir, `${hash}.json`);
  const file = path.join(cacheDir, `${hash}.${paid ? "mp3" : "wav"}`);
  return { id, paid, model, meta, file };
}

/** Speech that was already made for this text, voice and model, if any. */
export async function savedSpeech(text: string, voice: string, cacheDir: string): Promise<Speech | null> {
  const { meta, file } = locate(text, voice, cacheDir);
  try {
    return { file, ...JSON.parse(await readFile(meta, "utf8")) };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
    return null;
  }
}

/** Speak a text, reusing saved speech when there is some. */
export async function speak(text: string, voice: string, cacheDir: string): Promise<Speech> {
  const saved = await savedSpeech(text, voice, cacheDir);
  return saved ?? generate(text, voice, cacheDir);
}

async function generate(text: string, voice: string, cacheDir: string): Promise<Speech> {
  const { id, paid, model, meta, file } = locate(text, voice, cacheDir);
  const { audio, words } = paid ? await elevenlabs(text, id, model) : await kokoro(text, id);
  await mkdir(cacheDir, { recursive: true });
  await writeFile(file, audio);
  const saved = { duration: await audioDuration(file), words };
  // Written last, so an interrupted run never leaves a half-saved entry.
  await writeFile(`${meta}.tmp`, JSON.stringify(saved));
  await rename(`${meta}.tmp`, meta);
  return { file, ...saved };
}
