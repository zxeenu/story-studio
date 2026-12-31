import { expect, test } from "vitest";
import { botText, shortened, tooOldAt } from "./telegram";

test("fills in the bot's messages, and always marks them", () => {
  expect(botText("{name} asked for this: {title}", { name: "Dave", title: "The {name} Heist" }, " (Part 1/2)")).toBe(
    "🤖 Dave asked for this: The {name} Heist (Part 1/2)",
  );
  const long = botText("{title}", { name: "Dave", title: "a".repeat(3000) }, " (Part 1/2)");
  expect(long).toHaveLength(1024);
  expect(long).toMatch(/a \(Part 1\/2\)$/);
});

test("cuts a long request at a whole word", () => {
  expect(shortened("one two three", null)).toBe("one two three");
  expect(shortened("one two three", 7)).toBe("one two");
  expect(shortened("one two three", 10)).toBe("one two");
  expect(shortened("onetwothree", 5)).toBe("onetw");
});

test("a request is never kept for longer than Sprentor allows", () => {
  const at = new Date(0);
  const twelve = new Date(12 * 3_600_000);
  expect(tooOldAt(at, twelve, 3).getTime()).toBe(3 * 3_600_000);
  expect(tooOldAt(at, twelve, 24)).toEqual(twelve);
});
