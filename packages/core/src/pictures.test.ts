import { expect, test } from "vitest";
import { mentions, pictureMoments, picturePrompt, pictureScene, usesPictures } from "./pictures";
import { storySchema } from "./story";

const words = (n: number) => Array.from({ length: n }, () => "word").join(" ");
const story = (scenes: object[], more = {}) =>
  storySchema.parse({ title: "T", voice: "kokoro:af_heart", background: "illustrated", scenes, ...more });

test("short scenes share a picture, but never across parts", () => {
  const made = (...scenes: object[]) => pictureMoments(story(scenes));
  expect(made({ text: words(8) }, { text: words(8) }, { text: words(20) }, { text: words(3) })).toEqual([
    [0, 1],
    [2],
    [3],
  ]);
  expect(made({ text: words(3), breakAfter: true }, { text: words(3) })).toEqual([[0], [1]]);
});

test("a scene without a picture keeps the one before it", () => {
  const s = story([
    { text: "a" },
    { text: "b", picture: { shows: "B" } },
    { text: "c" },
    { text: "d", picture: { shows: "D" } },
  ]);
  expect(s.scenes.map((_, i) => pictureScene(s, i))).toEqual([1, 1, 1, 3]);
  expect(pictureScene(story([{ text: "a" }]), 0)).toBeNull();
  expect(usesPictures(story([{ text: "a", background: "ice" }]))).toBe(false);
});

test("everyone a picture names is described, and nobody else", () => {
  const s = story([{ text: "a", picture: { shows: "Bean squeezes the bottle." } }], {
    cast: [
      { name: "Bean", look: "an orange cat" },
      { name: "The Bottle", look: "a red cap" },
      { name: "Ann", look: "a tall woman" },
    ],
  });
  const prompt = picturePrompt(s, 0);
  expect(prompt).toContain("Bean: an orange cat. The Bottle: a red cap.");
  expect(prompt).not.toContain("tall woman");
  expect(mentions("A beanbag falls.", "Bean")).toBe(false);
});
