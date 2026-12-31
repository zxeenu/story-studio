import { expect, test } from "vitest";
import { storiesIn } from "./extract";

const story = (slug: string) => JSON.stringify({ slug, scenes: [{ text: 'A "quoted" } bracket.' }] }, null, 2);
const slugs = (text: string) =>
  storiesIn(text)
    .flatMap((s) => JSON.parse(s))
    .map((s) => s.slug);

test("finds every story in pasted text", () => {
  expect(slugs(story("a"))).toEqual(["a"]);
  expect(slugs(`[${story("a")}, ${story("b")}]`)).toEqual(["a", "b"]);
  expect(slugs(`Sure {it} [1]!\n\`\`\`json\n${story("a")}\n\`\`\`\nEnjoy {it}!`)).toEqual(["a"]);
  // A whole chat, with and without its code blocks.
  expect(slugs(`Example:\n\`\`\`json\n${story("a")}\n\`\`\`\nAnswer:\n\`\`\`json\n${story("b")}\n\`\`\``)).toEqual([
    "a",
    "b",
  ]);
  expect(slugs(`Example: ${story("a")} Answer: ${story("b")} and {"other": 1}`)).toEqual(["a", "b"]);
  expect(storiesIn("hello {there}")).toEqual([]);
});

test("keeps broken stories, so they are reported", () => {
  expect(storiesIn(`${story("a")} then {"slug": "b", "scenes": [,]}`)).toHaveLength(2);
  expect(storiesIn(`${story("a")} then ${story("b").slice(0, -4)}`)).toHaveLength(2);
});
