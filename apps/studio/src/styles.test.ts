import { expect, test } from "vitest";
import { listStyles, parseStyle, styleNamed } from "./styles";

test("every kind of story can be read, with the usual one first", async () => {
  const styles = await listStyles();
  expect(styles.length).toBeGreaterThan(1);
  expect(styles[0]!.id).toBe("strange");
});

test("a kind that no longer exists falls back to the usual one", async () => {
  expect((await styleNamed("gone")).id).toBe("strange");
});

test("a file with something missing says what", () => {
  expect(() => parseStyle("mine", "---\nname: Mine\n---\n")).toThrow(
    'prompts/styles/mine.md has no "description:" line at the top.',
  );
  expect(() =>
    parseStyle("mine", "---\nname: a\ndescription: b\nopening: c\nsurprise: d\n---\n\n## Who you are\n\nMe.\n"),
  ).toThrow('has no "## Plan" section');
});
