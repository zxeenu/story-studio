import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { env } from "./env";
import { savedSpeech, speak } from "./speech";
import { fitWords } from "./words";

test("squeezes timings that run past the recording, and leaves others alone", () => {
  const words = [
    { text: "One", start: 0, end: 4 },
    { text: "two", start: 5, end: 10 },
  ];
  expect(fitWords(words, 8)).toEqual([
    { text: "One", start: 0, end: 3.2 },
    { text: "two", start: 4, end: 8 },
  ]);
  expect(fitWords(words, 11)).toBe(words);
  expect(fitWords([], 1)).toEqual([]);
});

test("saves a new ElevenLabs voice with its timings corrected", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  const mp3 = path.join(dir, "in.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=d=2", mp3]);
  env.ELEVENLABS_API_KEY = "k";
  const alignment = {
    characters: [..."Hi yo"],
    character_start_times_seconds: [0, 0.5, 1, 1.5, 2],
    character_end_times_seconds: [0.5, 1, 1.5, 2, 4],
  };
  const audio_base64 = (await readFile(mp3)).toString("base64");
  vi.stubGlobal("fetch", async () => Response.json({ audio_base64, alignment }));
  const made = await speak("Hi yo", "elevenlabs:abc", dir);
  expect(made.words.at(-1)!.end).toBeCloseTo(made.duration);
  expect(made.words[1]!.start).toBeCloseTo((1.5 * made.duration) / 4);
  expect((await savedSpeech("Hi yo", "elevenlabs:abc", dir))!.words).toEqual(made.words);
});
