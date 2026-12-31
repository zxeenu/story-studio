import { storySchema } from "@vd/core";
import { expect, test } from "vitest";
import { withPictures } from "./pictures";
import { styleNamed } from "./styles";

const story = storySchema.parse({
  title: "T",
  voice: "kokoro:af_heart",
  background: "illustrated",
  scenes: [
    { text: "The roof fell in." },
    { text: "I ran.", picture: { shows: "Old" }, breakAfter: true },
    { text: "Then a cat called Bean came in." },
  ],
});
const said = {
  cast: [
    { name: "Bean", look: "a grey dog." },
    { name: "Boss", look: "a tall man." },
  ],
  pictures: [
    { who: ["Boss"], shows: "The roof falls." },
    { who: ["Bean", "Nobody"], shows: "Bean walks in." },
  ],
};

test("puts a picture on the first scene of every moment, and keeps regulars as they are", () => {
  const made = withPictures(story, said, [{ name: "Bean", look: "an orange cat" }]);
  expect(made.cast).toEqual([
    { name: "Bean", look: "an orange cat" },
    { name: "Boss", look: "a tall man" },
  ]);
  expect(made.scenes.map((s) => s.picture?.shows)).toEqual([
    "The roof falls. Boss can be seen too.",
    undefined,
    "Bean walks in.",
  ]);
  expect(() => withPictures(story, { ...said, pictures: said.pictures.slice(1) }, [])).toThrow(
    /left some pictures out/,
  );
});

test("Bean always looks the same", async () => {
  expect((await styleNamed("bean")).cast.map((c) => c.name)).toEqual(["Bean", "Bottle"]);
  expect((await styleNamed("strange")).cast).toEqual([]);
});
