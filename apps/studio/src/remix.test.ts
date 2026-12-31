import { storySchema, tidyDraft } from "@vd/core";
import { expect, test } from "vitest";
import { retellMaterial } from "./remix";
import { listStyles, pickSeed, styleNamed } from "./styles";

test("a request without an idea gets a random kind, and an idea that wasn't used yet", async () => {
  const styles = await listStyles();
  for (const s of styles) expect(s.seeds.length, s.id).toBeGreaterThan(4);
  const all = styles.flatMap((s) => s.seeds);
  expect(new Set(all).size).toBe(all.length);
  const picked = Array.from({ length: 200 }, () => pickSeed(styles));
  expect(new Set(picked.map((p) => p.style)).size).toBe(styles.length);
  for (const { style, text } of picked) expect(styles.find((s) => s.id === style)!.seeds).toContain(text);
  expect(pickSeed(styles, all.slice(0, -1)).text).toBe(all.at(-1));
  // After the last one, they start again.
  expect(all).toContain(pickSeed(styles, all).text);
});

test("a remix keeps the cast, the voices, the look and the number of parts", async () => {
  const story = storySchema.parse({
    title: "The Cellar",
    voice: "kokoro:bm_daniel",
    preset: "Deep",
    speed: 1,
    background: "rain.mp4",
    captions: "box",
    series: { name: "Home", episode: 2 },
    characters: [{ name: "Ida", voice: "kokoro:af_heart", preset: "Ida" }],
    scenes: [
      { text: "It was dark.", breakAfter: true },
      { text: "Who is there?", character: "Ida" },
    ],
  });
  const { section, fixed, parts } = retellMaterial(story, await styleNamed("absurd"));
  expect(parts).toBe(2);
  expect(section).toContain('It was dark. Ida: "Who is there?"');
  const draft = {
    title: "The Cellar Committee",
    characters: [{ name: "Ida", voice: "kokoro:am_wren" }],
    hashtags: ["cellar"],
    scenes: [{ text: "The committee met." }, { text: "I object to the stairs.", character: "Ida" }],
  };
  const rules = { narrators: [], voices: ["kokoro:am_wren"], backgrounds: [], sounds: [], music: [], fixed };
  const { title, scenes: _, hashtags: __, ...kept } = tidyDraft(draft, rules);
  expect(title).toBe("The Cellar Committee");
  expect(kept).toMatchObject({
    voice: "kokoro:bm_daniel",
    preset: "Deep",
    speed: 1,
    background: "rain.mp4",
    captions: "box",
    series: { name: "Home", episode: 2 },
    characters: [{ name: "Ida", voice: "kokoro:af_heart", preset: "Ida" }],
  });
});
