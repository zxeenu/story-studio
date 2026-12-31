import { expect, test } from "vitest";
import { readMarks, sameMarks, withMarks } from "./emphasis";

test("red words can be typed between asterisks", () => {
  expect(readMarks("She said *never*. It's *his house*, he said.")).toEqual({
    text: "She said never. It's his house, he said.",
    emphasis: ["never", "his", "house"],
  });
  // Half typed, or half a word.
  expect(readMarks("She said *nev")).toEqual({ text: "She said nev", emphasis: [] });
  expect(readMarks("un*believ*able")).toEqual({ text: "unbelievable", emphasis: ["unbelievable"] });
  expect(readMarks("** * **")).toEqual({ text: "  ", emphasis: [] });
});

test("what is shown reads back as the same scene", () => {
  for (const scene of [
    { text: "'Never,' she said. It's (really) his!", emphasis: ["never", "Its", "really"] },
    { text: "  The end\nis the end.", emphasis: ["end"] },
    { text: "Nothing here.", emphasis: ["gone"] },
    { text: "", emphasis: [] },
  ])
    expect(sameMarks(readMarks(withMarks(scene)), scene), scene.text).toBe(true);
  expect(withMarks({ text: "'Never,' she said.", emphasis: ["never"] })).toBe("'*Never*,' she said.");
});
