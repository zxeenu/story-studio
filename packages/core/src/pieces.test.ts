import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { linePieces, speak, speakLine } from "./speech";
import { cutPieces, spokenLines, storySchema } from "./story";

const scenes = (n: number) => Array.from({ length: n }, (_, i) => `Scene ${i} went by, and the ship drifted ${i * 7} miles past the quiet moon. Nobody said a word.`);

test("cuts long lines into pieces that lose nothing", () => {
  const all = scenes(300);
  const pieces = cutPieces(all);
  expect(pieces.join(" ")).toBe(all.join(" "));
  expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(920);
  expect(cutPieces(["Hi."])).toEqual(["Hi."]);
  // No sentences to cut at, and even a single endless word, still come out whole.
  for (const text of ["word ".repeat(3000).trim(), `start ${"x".repeat(2000)} end`, `${"A mild one. ".repeat(400)}Done.`]) expect(cutPieces([text]).join(" ")).toBe(text);
});

test("an edit changes only the pieces around it", () => {
  const before = scenes(300);
  for (const at of [0, 150, 299]) {
    const after = [...before];
    after[at] = "Something else happened here, and it took a good while longer to tell than it did the first time around.";
    const old = new Set(cutPieces(before));
    expect(cutPieces(after).filter((p) => !old.has(p)).length).toBeLessThanOrEqual(3);
  }
});

test("pays once for each piece, and keeps using a recording of the whole line", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  const mp3 = path.join(dir, "in.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=d=2", mp3]);
  const audio_base64 = (await readFile(mp3)).toString("base64");
  const paid: string[] = [];
  vi.stubEnv("ELEVENLABS_API_KEY", "k");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { text } = JSON.parse(init.body as string);
    if (paid.length === 3) return new Response("no", { status: 400 });
    paid.push(text);
    const characters = [...text];
    return Response.json({ audio_base64, alignment: { characters, character_start_times_seconds: characters.map((_, i) => (i * 2) / characters.length), character_end_times_seconds: characters.map((_, i) => ((i + 1) * 2) / characters.length) } });
  });
  const line = spokenLines(storySchema.parse({ title: "T", voice: "elevenlabs:abc", scenes: scenes(20).map((text) => ({ text })) })).story[0]!;
  // It fails part way, and the next try only pays for the rest.
  await expect(speakLine(line, dir)).rejects.toThrow();
  const count = cutPieces(line.scenes).length;
  expect(count).toBeGreaterThan(3);
  paid.unshift("");
  paid.length = 4;
  await speakLine(line, dir);
  expect(new Set(paid).size).toBe(count + 1);
  expect(paid).toHaveLength(count + 1);
  const whole = await speak(line.text, line.voice, dir);
  expect(await linePieces(line, dir)).toMatchObject([{ text: line.text, speech: { file: whole.file } }]);
});
