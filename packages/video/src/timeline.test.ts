import { spokenLines, storySchema } from "@vd/core";
import { expect, test } from "vitest";
import { buildTimeline } from "./timeline";

const base = { recap: null, music: "m", background: (n: string) => n, showSafeZones: false };
const say = (src: string, texts: string[], loudness: number, lead = 0.3) => {
  const words = texts.map((text, i) => ({ text, start: lead + i, end: lead + i + 0.8 }));
  return { src, words, duration: words.at(-1)!.end + 0.8, loudness, from: lead, to: words.at(-1)!.end };
};
const story = (scenes: object[], extra: object = {}) =>
  storySchema.parse({
    title: "T",
    voice: "elevenlabs:abc",
    characters: [
      { name: "Captain", voice: "kokoro:am_onyx" },
      { name: "Ghost", voice: "kokoro:am_voss" },
    ],
    scenes,
    ...extra,
  });

test("cuts the story into lines wherever the voice changes", () => {
  const s = story(
    [
      { text: "One." },
      { text: "Two." },
      { text: "Hey you.", character: "Captain" },
      { text: "Boo.", character: "Ghost" },
      { text: "End." },
    ],
    { recap: "Before.", speed: 1.1 },
  );
  expect(spokenLines(s)).toEqual({
    story: [
      { text: "One. Two.", scenes: ["One.", "Two."], voice: "elevenlabs:abc", speed: 1.1 },
      { text: "Hey you.", scenes: ["Hey you."], voice: "kokoro:am_onyx", speed: 0.9 },
      { text: "Boo.", scenes: ["Boo."], voice: "kokoro:am_voss", speed: 1.15 },
      { text: "End.", scenes: ["End."], voice: "elevenlabs:abc", speed: 1.1 },
    ],
    recap: { text: "Before.", scenes: ["Before."], voice: "elevenlabs:abc", speed: 1.1 },
  });
});

test("a story with one voice plays as it always did", () => {
  const [part] = buildTimeline({
    ...base,
    story: story([{ text: "One two." }, { text: "Three." }]),
    speech: [[say("a", ["One", "two.", "Three."], -18)]],
  });
  expect(part!.speech).toEqual([{ src: "a", from: 0, duration: expect.closeTo(3.9), trim: 0, volume: 1 }]);
  expect(part!.musicLevel).toBe(1);
});

test("speakers follow each other closely, at the same loudness, across parts", () => {
  const s = story(
    [{ text: "One two." }, { text: "Hey you.", character: "Captain", breakAfter: true }, { text: "End." }],
    { recap: "Before." },
  );
  const parts = buildTimeline({
    ...base,
    story: s,
    speech: [[say("a", ["One", "two."], -18)], [say("b", ["Hey", "you."], -24)], [say("c", ["End."], -18, 0.1)]],
    recap: [say("r", ["Before."], -18)],
  });
  const [one, two] = parts;
  const gap = one!.words[2]!.start - one!.words[1]!.end;
  expect(gap).toBeCloseTo(0.5);
  // What is heard matches when the captions show.
  const heard = one!.speech[1]!;
  expect(heard.from - heard.trim + 0.3).toBeCloseTo(one!.words[2]!.start);
  expect(one!.speech.map((c) => [c.src, +c.volume!.toFixed(3)])).toEqual([
    ["a", 0.501],
    ["b", 1],
  ]);
  expect(one!.musicLevel).toBeCloseTo(0.501, 3);
  expect(two!.speech.filter((c) => c.duration > 0.3).map((c) => c.src)).toEqual(["r", "c"]);
  const end = two!.speech.at(-1)!;
  expect(end.from - end.trim + 0.1).toBeCloseTo(two!.words.at(-1)!.start);
});

test("sounds play as a scene starts or right after it, and never outlast the part", () => {
  const s = story(
    [
      { text: "One two.", sound: "a.wav" },
      { text: "Three.", sound: "b.wav", soundAt: "end", breakAfter: true },
      { text: "End.", sound: "gone.wav" },
    ],
    { captions: "box", series: { name: "S", episode: 4 } },
  );
  const [one, two] = buildTimeline({
    ...base,
    story: s,
    sound: (n) => (n === "gone.wav" ? null : { src: n, duration: 60 }),
    speech: [[say("v", ["One", "two.", "Three.", "End."], -18)]],
  });
  expect(one!.sounds!.map((x) => x.src)).toEqual(["a.wav", "b.wav"]);
  expect(one!.sounds![0]!.from).toBe(0);
  expect(one!.sounds![1]!.from).toBeCloseTo(one!.words[2]!.end);
  for (const x of one!.sounds!) expect(x.from + x.duration).toBeLessThanOrEqual(one!.duration + 1e-9);
  expect(two!.sounds).toEqual([]);
  expect(two).toMatchObject({ captions: "box", episode: 4 });
});

test("shows each scene's picture, with stars where there is none", () => {
  const s = story([{ text: "One." }, { text: "Two." }, { text: "Three." }, { text: "Four.", background: "ice" }], {
    background: "illustrated",
  });
  const part = (picture: (n: number) => string | null) =>
    buildTimeline({ ...base, story: s, speech: [[say("a", ["One.", "Two.", "Three.", "Four."], -20)]], picture })[0]!;
  const drawn = part((n) => ["a.jpg", "a.jpg", "b.jpg", null][n]!);
  expect(drawn.scenes.map((x) => [x.background, x.move])).toEqual([
    ["a.jpg", 0],
    ["b.jpg", 1],
    ["ice", undefined],
  ]);
  expect(drawn.captionsLow).toBe(true);
  const without = part(() => null);
  expect(without.scenes.map((x) => x.background)).toEqual(["starfield", "ice"]);
  expect(without.captionsLow).toBeUndefined();
});
