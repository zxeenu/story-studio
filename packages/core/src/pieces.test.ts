import { execFileSync } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { env } from "./env";
import { creditsLeft, linePieces, sceneSpeech, speak, speakLine } from "./speech";
import {
  ADAM,
  bestMan,
  canPay,
  creditsFor,
  cutPieces,
  nextEpisode,
  partWords,
  promptVoices,
  seriesPrompt,
  sceneLine,
  spokenLines,
  storySchema,
  withFreeVoices,
} from "./story";

const scenes = (n: number) =>
  Array.from(
    { length: n },
    (_, i) => `Scene ${i} went by, and the ship drifted ${i * 7} miles past the quiet moon. Nobody said a word.`,
  );

test("cuts long lines into pieces that lose nothing", () => {
  const all = scenes(300);
  const pieces = cutPieces(all);
  expect(pieces.join(" ")).toBe(all.join(" "));
  expect(Math.max(...pieces.map((p) => p.length))).toBeLessThanOrEqual(920);
  expect(cutPieces(["Hi."])).toEqual(["Hi."]);
  // No sentences to cut at, and even a single endless word, still come out whole.
  for (const text of [
    "word ".repeat(3000).trim(),
    `start ${"x".repeat(2000)} end`,
    `${"A mild one. ".repeat(400)}Done.`,
  ])
    expect(cutPieces([text]).join(" ")).toBe(text);
});

test("an edit changes only the pieces around it", () => {
  const before = scenes(300);
  for (const at of [0, 150, 299]) {
    const after = [...before];
    after[at] =
      "Something else happened here, and it took a good while longer to tell than it did the first time around.";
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
  env.ELEVENLABS_API_KEY = "k";
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { text } = JSON.parse(init.body as string);
    if (paid.length === 3) return new Response("no", { status: 400 });
    paid.push(text);
    const characters = [...text];
    return Response.json({
      audio_base64,
      alignment: {
        characters,
        character_start_times_seconds: characters.map((_, i) => (i * 2) / characters.length),
        character_end_times_seconds: characters.map((_, i) => ((i + 1) * 2) / characters.length),
      },
    });
  });
  const line = spokenLines(
    storySchema.parse({ title: "T", voice: "elevenlabs:abc", scenes: scenes(20).map((text) => ({ text })) }),
  ).story[0]!;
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

test("characters are checked, and voices once set on scenes become characters", () => {
  const base = { title: "T", voice: "kokoro:am_silas" };
  const old = storySchema.parse({
    ...base,
    scenes: [
      { text: "Hi." },
      { text: "Yo.", voice: "kokoro:bm_george" },
      { text: "Hm.", voice: "elevenlabs:x1" },
      { text: "Ha.", voice: "kokoro:bm_george" },
      { text: "So.", voice: base.voice },
    ],
  });
  expect(old.characters).toEqual([
    { name: "George", voice: "kokoro:bm_george" },
    { name: "Character 2", voice: "elevenlabs:x1" },
  ]);
  expect(old.scenes.map((s) => s.character)).toEqual([undefined, "George", "Character 2", "George", undefined]);
  expect(spokenLines(old).story.map((l) => l.voice)).toEqual([
    base.voice,
    "kokoro:bm_george",
    "elevenlabs:x1",
    "kokoro:bm_george",
    base.voice,
  ]);
  expect(storySchema.parse(old)).toEqual(old);
  const why = (extra: object) =>
    storySchema.safeParse({ ...base, scenes: [{ text: "Hi." }], ...extra }).error?.issues[0]?.message;
  const mara = { name: "Mara", voice: "kokoro:bf_emma" };
  expect(why({ characters: [mara], scenes: [{ text: "Hi.", character: "Mara" }] })).toBeUndefined();
  expect(why({ scenes: [{ text: "Hi.", character: "Mara" }] })).toMatch(/said by “Mara”/);
  expect(why({ characters: [mara, mara] })).toMatch(/two characters/);
  expect(why({ characters: [{ ...mara, name: "Narrator" }] })).toMatch(/leave the narrator out/);
});

test("knows when credits run out, and swaps in free voices", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  env.ELEVENLABS_API_KEY = "k";
  vi.stubGlobal("fetch", async (url: string) =>
    url.includes("subscription")
      ? new Response("no", { status: 401 })
      : new Response(
          '{"detail":{"message":"You have 40 credits remaining, while 85 credits are required for this request."}}',
          { status: 401 },
        ),
  );
  expect(await creditsLeft(dir)).toBeNull();
  await expect(speak("Hello there", "elevenlabs:abc", dir)).rejects.toThrow(/Not enough/);
  expect(await creditsLeft(dir)).toBe(40);
  expect(canPay({ elevenlabs: true, credits: 40 })).toBe(false);
  expect(canPay({ elevenlabs: true, credits: 1000 }, 1000)).toBe(true);
  expect(canPay({ elevenlabs: true, credits: 700 }, 1000)).toBe(false);
  expect(canPay({ elevenlabs: true, credits: null }, 1000)).toBe(true);
  expect(canPay({ elevenlabs: false, credits: null })).toBe(false);
  const s = storySchema.parse({
    title: "T",
    voice: ADAM,
    speed: 1,
    characters: [
      { name: "A", voice: "elevenlabs:w" },
      { name: "B", voice: "elevenlabs:m" },
      { name: "C", voice: "kokoro:am_voss" },
    ],
    scenes: [{ text: "Hi.", character: "B" }],
  });
  const free = withFreeVoices(s, (v) => v === "elevenlabs:w");
  expect([free.voice, free.speed, ...free.characters!.map((c) => c.voice)]).toEqual([
    "kokoro:bm_daniel",
    1,
    "kokoro:af_heart",
    "kokoro:am_wren",
    "kokoro:am_voss",
  ]);
  expect(free.scenes).toEqual(s.scenes);
  // George is there to choose, but never stands in by himself, even for a big cast.
  const men = Array.from({ length: 8 }, (_, i) => ({ name: `M${i}`, voice: `elevenlabs:m${i}` }));
  const cast = withFreeVoices({ ...s, characters: men }, () => false);
  expect([cast.voice, ...cast.characters!.map((c) => c.voice), bestMan(false), bestMan(true)]).not.toContain(
    "kokoro:bm_george",
  );
});

test("the prompt recommends voices the credits can pay for", () => {
  const at = (credits: number | null, elevenlabs = true) => promptVoices({ elevenlabs, credits });
  const [heart, daniel, wren] = ["kokoro:af_heart", "kokoro:bm_daniel", "kokoro:am_wren"];
  expect(at(10_000)).toMatchObject({ voice: ADAM, speed: 1, narratorMan: ADAM, man: ADAM });
  expect(at(null)).toMatchObject({ voice: ADAM, man: ADAM });
  expect(at(1363)).toMatchObject({
    voice: heart,
    speed: 0.95,
    narratorMan: daniel,
    man: ADAM,
    secondMan: daniel,
    rule: expect.stringContaining("under 250 words"),
  });
  for (const none of [at(40), at(0), at(null, false)]) {
    expect(none).toMatchObject({ voice: heart, narratorMan: daniel, man: daniel, secondMan: wren });
    expect(JSON.stringify(none)).not.toContain("elevenlabs:");
  }
  expect(at(10_000).narrators).toBe(
    `| A woman | \`${heart}\` | \`0.95\` | 240 to 300 |\n| A man, or anyone | \`${ADAM}\` | \`1\` | 200 to 250 |`,
  );
  expect(at(0).narrators).toBe(
    `| A woman, or anyone | \`${heart}\` | \`0.95\` | 240 to 300 |\n| A man | \`${daniel}\` | \`1\` | 310 to 400 |`,
  );
  // Whatever limit is given, a story that keeps to it can be paid for.
  for (let credits = 100; credits < 20_000; credits += 37) {
    const words = Number(/under ([\d,]+) words/.exec(at(credits).rule)?.[1]?.replace(",", "") ?? 0);
    expect(creditsFor(words * 6)).toBeLessThanOrEqual(credits);
  }
});

test("listening to one scene makes only its piece, which the whole line then uses", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  const mp3 = path.join(dir, "in.mp3");
  execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=d=2", mp3]);
  const audio_base64 = (await readFile(mp3)).toString("base64");
  const paid: string[] = [];
  env.ELEVENLABS_API_KEY = "k";
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    const { text } = JSON.parse(init.body as string);
    paid.push(text);
    const characters = [...text];
    return Response.json({
      audio_base64,
      alignment: {
        characters,
        character_start_times_seconds: characters.map((_, i) => (i * 2) / characters.length),
        character_end_times_seconds: characters.map((_, i) => ((i + 1) * 2) / characters.length),
      },
    });
  });
  const story = storySchema.parse({
    title: "T",
    voice: "elevenlabs:abc",
    characters: [{ name: "Cap", voice: "elevenlabs:cap" }],
    scenes: [
      ...scenes(20).map((text) => ({ text })),
      { text: "Hold the door, all of you.", character: "Cap" },
      { text: "So we did." },
    ],
  });
  const { line, scene } = sceneLine(story, 9)!;
  const piece = cutPieces(line.scenes).find((p) => p.includes(line.scenes[9]!))!;
  expect(await sceneSpeech(line, scene, false, dir)).toEqual({ clips: null, letters: piece.length });
  expect(paid).toEqual([]);
  const { clips } = await sceneSpeech(line, scene, true, dir);
  expect(paid).toEqual([piece]);
  // The stretch holds the scene's words and no others.
  const heard = clips!.flatMap((c) =>
    c.speech.words.filter((w) => w.start >= c.start && w.end <= c.end).map((w) => w.text),
  );
  expect(heard.join(" ")).toBe(line.scenes[9]);
  await sceneSpeech(line, scene, true, dir);
  expect(paid).toHaveLength(1);
  await speakLine(line, dir);
  expect(paid).toHaveLength(cutPieces(line.scenes).length);
  expect(sceneLine(story, 20)).toMatchObject({
    line: { voice: "elevenlabs:cap", text: "Hold the door, all of you." },
    scene: 0,
  });
  expect(sceneLine(story, 21)).toMatchObject({ line: { voice: "elevenlabs:abc" }, scene: 0 });
  // A blank scene doesn't get in the way of the others, or play.
  const blank = { ...story, scenes: [{ ...story.scenes[0]!, text: "" }, ...story.scenes] };
  expect(sceneLine(blank, 0)).toBeNull();
  expect(sceneLine(blank, 10)).toEqual({ line, scene });
});

test("the next episode keeps the cast and look, and the prompt says what happened", () => {
  const one = storySchema.parse({
    title: "The Door",
    voice: "kokoro:bm_daniel",
    speed: 1,
    background: "ice",
    music: "m.ogg",
    captions: "box",
    hashtags: ["a"],
    series: { name: "Night Shift", episode: 1 },
    characters: [{ name: "Cap", voice: "kokoro:am_voss" }],
    recap: "A door knocked.",
    scenes: [
      { text: "It knocked.", sound: "knock.wav" },
      { text: "Leave it.", character: "Cap" },
    ],
  });
  const two = nextEpisode(one, 2);
  expect(two).toMatchObject({
    voice: one.voice,
    speed: 1,
    characters: one.characters,
    background: "ice",
    music: "m.ogg",
    captions: "box",
    hashtags: ["a"],
    series: { name: "Night Shift", episode: 2 },
  });
  expect(two.scenes).toHaveLength(1);
  expect(two.recap).toBeUndefined();
  const text = seriesPrompt([one, { ...two, title: "The Window" }]);
  expect(text).toContain('"series": {"name":"Night Shift","episode":3}');
  expect(text).toContain("310 to 400 words");
  expect(text).toContain('Episode 1, "The Door". A door knocked.');
  expect(seriesPrompt([one])).toContain('It knocked. Cap: "Leave it."');
  expect(partWords("kokoro:af_heart", 0.95)).toEqual(partWords("kokoro:af_heart"));
  expect(storySchema.safeParse({ ...one, series: { name: " ", episode: 1 } }).success).toBe(false);
});
