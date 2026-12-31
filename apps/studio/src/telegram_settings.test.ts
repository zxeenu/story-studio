import { telegramSettingsSchema } from "@vd/core";
import { expect, test } from "vitest";
import { backgroundsFor, changeSettings, type Choices } from "./telegram_settings";

const now = telegramSettingsSchema.parse({ paused: false, maxParts: 2 });
const choices: Choices = {
  kinds: [
    { id: "strange", name: "Strange tales" },
    { id: "bean", name: "Bean saves the day" },
  ],
  backgrounds: backgroundsFor(["Parkour.mp4"], ["starfield"], true),
  narrators: [{ id: "kokoro:af_bella", name: "Bella" }],
  canUse: (ai) => ai === "local" || ai === "gemini-helium",
};
const set = (typed: string) => changeSettings(typed, now, choices);

test("changes one setting and leaves the rest", () => {
  const changes: [string, object][] = [
    ["parts 3", { maxParts: 3 }],
    ["length 1:30", { maxSeconds: 90 }],
    ["LENGTH usual", { maxSeconds: null }],
    ["cut off", { cut: false }],
    ["letters 300", { maxLetters: 300 }],
    ["hours 2", { maxHours: 2 }],
    ["writer gemini", { ai: "gemini-helium" }],
    ["kind Bean saves the day", { style: "bean" }],
    ["background parkour", { background: "Parkour.mp4" }],
    ["background illustrated", { background: "illustrated" }],
    ["narrator bella", { narrator: "kokoro:af_bella" }],
    ["pause", { paused: true }],
  ];
  for (const [typed, change] of changes)
    expect(set(typed)).toMatchObject({ ok: true, settings: { ...now, ...change } });
  expect(set("length 1:30").text).toBe("length was 1:30, and is now 1:30.");
});

test("refuses what the Settings page wouldn't allow, and says what can be", () => {
  for (const typed of [
    "parts 9",
    "parts two",
    "length 9:00",
    "length 0:10",
    "writer opus",
    "kind gone",
    "background x",
  ])
    expect(set(typed)).toMatchObject({ ok: false, settings: null });
  expect(set("writer opus").text).toBe("writer can't be that. It can be: local, gemini.");
  expect(set("constructor x").text).toContain("There is no setting with that name");
  expect(set("caption hello").ok).toBe(false);
});

test("shows the settings without changing them", () => {
  expect(set("")).toMatchObject({ ok: true, settings: null });
  expect(set("").text).toContain("length: 1:30");
  expect(set("").text).toContain("To see what one can be: .story-set kind");
  expect(set("narrator").text).toBe("narrator: any\nIt can be: any, bella.");
  expect(set("kind").text).toBe("kind: strange\nIt can be: strange, bean.");
});
