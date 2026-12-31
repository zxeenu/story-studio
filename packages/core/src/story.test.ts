import { mkdtemp, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  soundIn,
  charactersToWords,
  countWords,
  estimateSpeech,
  PermanentError,
  splitParts,
  storyFields,
  storyFileSchema,
  storySchema,
  timeScenes,
  wordMismatch,
} from "./index";
import { env } from "./env";
import { speak } from "./speech";

const make = (n: number, extra: object = {}, breaks: number[] = []) =>
  storySchema.parse({
    title: "T",
    voice: "kokoro:af_heart",
    scenes: Array.from({ length: n }, (_, i) => ({ text: "One two.", breakAfter: breaks.includes(i) })),
    ...extra,
  });
/** Each scene lasts `sec` seconds. */
const timed = (story: ReturnType<typeof make>, sec: number) => {
  const words = story.scenes.flatMap((_, i) => [
    { text: "One", start: i * sec, end: i * sec + 0.4 },
    { text: "two.", start: i * sec + 0.5, end: (i + 1) * sec },
  ]);
  return timeScenes(story, words, story.scenes.length * sec);
};
afterEach(() => vi.unstubAllGlobals());

test("fills defaults and rejects bad stories", () => {
  expect(make(1).split).toEqual({ targetSeconds: 75, minSeconds: 60 });
  expect(storySchema.safeParse({ ...make(1), scenes: [] }).success).toBe(false);
  expect(storySchema.safeParse({ ...make(1), voice: "adam" }).success).toBe(false);
  expect(storySchema.safeParse({ ...make(1), split: { targetSeconds: 30 } }).success).toBe(false);
});

test("characters become words, with lone dashes joined to the word before", () => {
  const chars = [..."Hi — it's me."];
  const words = charactersToWords(
    chars,
    chars.map((_, i) => i),
    chars.map((_, i) => i + 1),
  );
  expect(words.map((w) => w.text)).toEqual(["Hi —", "it's", "me."]);
  expect(words[1]).toMatchObject({ start: 5, end: 9 });
  expect(countWords("Hi — it's me.")).toBe(words.length);
});

test("estimates one timing per spoken word", () => {
  const text = "Hi — it's me. Really, me!";
  const { words, duration } = estimateSpeech(text);
  expect(words).toHaveLength(countWords(text));
  expect(duration).toBeGreaterThan(words.at(-1)!.end);
});

test("splits evenly, avoids short leftovers, and honours marked breaks", () => {
  const lengths = (s: ReturnType<typeof make>, sec: number) => splitParts(s, timed(s, sec)).map((p) => p.end - p.start);
  expect(lengths(make(15), 10)).toEqual([70, 80]);
  expect(lengths(make(10), 10)).toEqual([100]);
  expect(lengths(make(23), 10)).toHaveLength(3);
  expect(lengths(make(4, {}, [0]), 10)).toEqual([10, 30]);
});

test("refuses speech whose words don't match the story", () => {
  expect(() => timeScenes(make(2), [{ text: "One", start: 0, end: 1 }], 1)).toThrow(/near “/);
});

test("calls ElevenLabs with timings", async () => {
  env.ELEVENLABS_API_KEY = undefined;
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  await expect(speak("Hi", "elevenlabs:abc", dir)).rejects.toThrow(/ELEVENLABS_API_KEY/);
  env.ELEVENLABS_API_KEY = "k";
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => new Response("quota", { status: 401 }));
  vi.stubGlobal("fetch", fetchMock);
  await expect(speak("Hi", "elevenlabs:abc", dir)).rejects.toThrow(PermanentError);
  expect(fetchMock.mock.calls[0]![0]).toContain("/v1/text-to-speech/abc/with-timestamps");
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({ text: "Hi", model_id: "eleven_v4" });
  fetchMock.mockImplementation(
    async () =>
      new Response(
        '{"detail":{"message":"This request exceeds your quota of 10000. You have 1704 credits remaining, while 8085 credits are required for this request."}}',
        { status: 401 },
      ),
  );
  await expect(speak("Hi", "elevenlabs:abc", dir)).rejects.toThrow("needs 8,085 and you have 1,704 left");
  // It may have been paid for, so it isn't tried again by itself.
  fetchMock.mockImplementation(async () => {
    throw new TypeError("fetch failed");
  });
  await expect(speak("Hi", "elevenlabs:abc", dir)).rejects.toThrow(PermanentError);
  fetchMock.mockImplementation(async () => new Response("slow down", { status: 429 }));
  await expect(speak("Hi", "elevenlabs:abc", dir)).rejects.not.toThrow(PermanentError);
});

test("every file in stories/ is valid and has its own slug", async () => {
  const folder = path.resolve(import.meta.dirname, "../../../stories");
  const files = (await readdir(folder)).filter((f) => f.endsWith(".json"));
  const slugs = await Promise.all(
    files.map(async (f) => storyFileSchema.parse(JSON.parse(await readFile(path.join(folder, f), "utf8"))).slug),
  );
  expect(new Set(slugs).size).toBe(files.length);
  expect(storyFileSchema.safeParse(make(1)).success).toBe(false);
  expect(storyFileSchema.safeParse({ ...make(1), slug: "Not OK" }).success).toBe(false);
});

test("the story prompt matches the schema", async () => {
  const prompt = (await readFile(path.resolve(import.meta.dirname, "../../../prompts/story.md"), "utf8"))
    .replaceAll("{{voice}}", "kokoro:am_onyx")
    .replaceAll("{{speed}}", "0.85");
  const example = storyFileSchema.parse(JSON.parse(/```json\n([\s\S]*?)```/.exec(prompt)![1]!));
  for (const s of example.scenes) for (const word of s.emphasis) expect(s.text).toContain(word);
  // Every setting is explained, except part lengths, caption styles, series and pictures, which the studio takes care of.
  const fields = [
    ...["slug", ...Object.keys(storyFields)].filter((k) => !["split", "captions", "series", "cast"].includes(k)),
    ...Object.keys(storyFields.scenes.element.shape).filter((k) => k !== "picture"),
  ];
  for (const field of fields) expect(prompt).toContain(`| \`${field}\` |`);
});

test("says where speech and text stop matching", () => {
  const timed = (...texts: string[]) => texts.map((text) => ({ text, start: 0, end: 1 }));
  expect(
    wordMismatch(
      "He was overjoyed. 'You came back,' he said.",
      timed("He", "was", "overjoyed.", "'You", "came", "back,'", "he", "said."),
    ),
  ).toBeNull();
  expect(
    wordMismatch(
      "He was overjoyed. 'You came back,' he said.",
      timed("He", "was", "overjoyed.'You", "came", "back,'", "he", "said."),
    ),
  ).toContain("overjoyed. 'You");
});

test("shares speech asked for twice at once, and never saves speech with the wrong words", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "vd-"));
  const wav = Buffer.alloc(44 + 4800);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + 4800, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24);
  wav.writeUInt32LE(48000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(4800, 40);
  const answer =
    (...texts: string[]) =>
    async () =>
      Response.json({ wavBase64: wav.toString("base64"), words: texts.map((text) => ({ text, start: 0, end: 0.1 })) });
  const fetchMock = vi.fn(answer("Hi.'You"));
  vi.stubGlobal("fetch", fetchMock);
  await expect(speak("Hi. 'You", "kokoro:am_onyx", dir)).rejects.toThrow(/near “/);
  fetchMock.mockImplementation(answer("Hi.", "'You"));
  const [a, b] = await Promise.all([
    speak("Hi. 'You", "kokoro:am_onyx", dir),
    speak("Hi. 'You", "kokoro:am_onyx", dir),
  ]);
  expect(a).toEqual(b);
  await speak("Hi. 'You", "kokoro:am_onyx", dir);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test("a sound only goes with a line that mentions what makes it", () => {
  expect(soundIn("The cables snapped with a sound like a gunshot.", "boom.wav")).toBe("end");
  expect(soundIn("Knocks came from inside the freezer that night.", "knock.wav")).toBe("start");
  for (const [line, sound] of [
    ["The phrase 'Happy New Year' was flagged as a potential declaration of war.", "rumble.wav"],
    ["I am a toasted manual for a bread maker sitting on a dusty shelf.", "boom.wav"],
    ["He pulled a gold ring from his pocket.", "chime.wav"],
    ["It was a banger of a party.", "boom.wav"],
    ["The crowd gasped as I showed them the receipt.", "riser.wav"],
  ] as const)
    expect(soundIn(line, sound)).toBeNull();
  // Someone's own file.
  expect(soundIn("Then a duck quacked twice.", "duck-quack.mp3")).toBe("start");
  expect(soundIn("Then it was quiet.", "duck-quack.mp3")).toBeNull();
});
