import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { storySchema, telegramSettingsSchema } from "@vd/core";
import { expect, test } from "vitest";
import { changeSettings } from "./telegram_settings";

// Before the database is opened, so the real one is never touched.
process.env.DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "vd-")), "test.sqlite")}`;
const { chaosSpeed, withChaos } = await import("./chaos");
const { kindCommand, kindOf, styleFrom } = await import("./kinds");
const { listStyles, pickSeed, styleNamed } = await import("./styles");

const said = {
  description: "Every argument is settled by dancing it.",
  opening: "the first step.",
  reminder: "Everyone\ndances.",
  who: "You write about people who dance.",
  plan: ["The last pose.", "Who falls."],
  telling: ["Open mid-leap.", "- Nobody explains."],
  seeds: ["a bank manager refuses a loan in slow motion", "a parking dispute in three movements"],
};
const never = new AbortController().signal;

test("a kind that doesn't exist is made up, for that chat only", async () => {
  let made = 0;
  const make = async (name: string) => {
    made++;
    return styleFrom(name, said);
  };
  const ask = (typed: string, chat = 1) => kindCommand(typed, chat, "local", never, make);
  expect(await ask("kind Interpretive Dance")).toMatchObject({ ok: true, settings: null });
  expect(kindOf(1)).toBe("interpretive-dance");
  expect(kindOf(2)).toBeUndefined();
  const style = await styleNamed("interpretive-dance");
  expect(style).toMatchObject({ name: "Interpretive Dance", reminder: "Everyone dances.", madeUp: true });
  expect(style.telling).toBe("- Open mid-leap.\n- Nobody explains.");
  expect(said.seeds).toContain(pickSeed([style]).text);
  // The second time, it's there.
  await ask("KIND interpretive dance", 2);
  expect(kindOf(2)).toBe("interpretive-dance");
  expect(made).toBe(1);
  // One of the files, by its id or its name, goes through the settings and ends it here.
  for (const typed of ["kind bean", "kind Bean saves the day", "kind", "", "parts 2", "kind 99", "kind Chaos"])
    expect(await ask(typed), typed).toBeNull();
  expect(kindOf(1)).toBeUndefined();
  expect(kindOf(2)).toBe("interpretive-dance");
  // Nothing changes when it can't be written.
  const failed = await kindCommand("kind mime trial", 2, "local", never, async () => Promise.reject(new Error("no")));
  expect(failed).toMatchObject({ ok: false });
  expect(kindOf(2)).toBe("interpretive-dance");
  expect((await listStyles()).filter((s) => s.madeUp)).toHaveLength(1);
});

test("chaos ignores the background and sounds that were chosen, and stays a story", () => {
  const story = storySchema.parse({
    title: "Calm",
    voice: "kokoro:af_heart",
    background: "starfield",
    scenes: Array.from({ length: 12 }, () => ({ text: "Quiet.", sound: "calm.mp3", background: "ocean" })),
  });
  for (let i = 0; i < 100; i++) {
    const speed = chaosSpeed();
    const wild = storySchema.parse({
      ...withChaos(story, { backgrounds: ["warp", "signal"], sounds: ["gong.mp3", "cat.mp3"] }),
      speed,
    });
    expect(["warp", "signal"]).toContain(wild.background);
    expect(wild.scenes.every((s) => !s.background && s.sound !== "calm.mp3")).toBe(true);
    expect(wild.scenes.some((s) => s.sound)).toBe(true);
    expect(wild.scenes.map((s) => s.text)).toEqual(story.scenes.map((s) => s.text));
  }
  expect(withChaos(story, { backgrounds: [], sounds: [] }).scenes.some((s) => s.sound)).toBe(false);
});

test("chaos can be turned off, but it isn't encouraged", () => {
  const now = telegramSettingsSchema.parse({ paused: false, maxParts: 2 });
  const choices = { kinds: [], backgrounds: [], narrators: [], canUse: () => true };
  const on = changeSettings("chaos on", now, choices);
  expect(on.settings).toEqual({ ...now, chaos: true });
  expect(changeSettings("kind Chaos", now, choices)).toEqual(on);
  const off = changeSettings("chaos off", on.settings!, choices);
  expect(off.settings).toEqual(now);
  expect(off.text).toContain("undo your mistake");
});
