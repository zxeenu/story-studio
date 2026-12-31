import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { storySchema } from "@vd/core";
import { expect, test } from "vitest";

// Before the database is opened, so the real one is never touched.
process.env.DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "vd-")), "test.sqlite")}`;
const { prepareDatabase } = await import("./migrate");
const { createStory, createVideo, getStory, listVersions } = await import("./index");
const { addPreset, changePreset, deletePreset, listPresets, presetsInUse } = await import("./presets");

const story = (title: string, extra: object) =>
  storySchema.parse({
    title,
    voice: "kokoro:am_michael",
    scenes: [{ text: "It began." }, { text: "Hello there.", character: "Cat" }],
    characters: [{ name: "Cat", voice: "kokoro:af_heart" }],
    ...extra,
  });

test("changing a preset changes the stories that use it, and leaves what videos were made from", async () => {
  await prepareDatabase();
  await addPreset({ name: "Deep", voice: "kokoro:bm_daniel", speed: 0.8 });
  await expect(addPreset({ name: "deep", voice: "kokoro:bm_daniel", speed: null })).rejects.toThrow("already");
  const narrated = await createStory(story("Narrated", { voice: "kokoro:bm_daniel", speed: 0.8, preset: "Deep" }));
  const cat = { name: "Cat", voice: "kokoro:bm_daniel", preset: "Deep" };
  const filmed = await createStory(story("Filmed", { characters: [cat] }));
  const other = await createStory(story("Other", {}));
  // Someone gave it another voice since, so it no longer follows.
  const strayed = await createStory(story("Strayed", { voice: "kokoro:am_wren", preset: "Deep" }));
  await createVideo({
    id: "v",
    storySlug: filmed,
    storyVersion: 1,
    story: (await getStory(filmed)).story,
    draft: false,
    music: false,
    background: null,
  });
  expect((await presetsInUse())[0]!.usedBy.sort()).toEqual(["Filmed", "Narrated"]);

  expect(await changePreset("Deep", { name: "Deeper", voice: "kokoro:am_onyx", speed: 0.75 })).toBe(2);
  expect(await getStory(narrated)).toMatchObject({
    version: 1,
    story: { voice: "kokoro:am_onyx", preset: "Deeper", speed: 0.75 },
  });
  expect(await getStory(filmed)).toMatchObject({
    version: 2,
    story: { voice: "kokoro:am_michael", characters: [{ name: "Cat", voice: "kokoro:am_onyx", preset: "Deeper" }] },
  });
  expect(await listVersions(filmed)).toHaveLength(2);
  for (const slug of [other, strayed]) expect((await getStory(slug)).version).toBe(1);
  expect((await getStory(strayed)).story.voice).toBe("kokoro:am_wren");

  await deletePreset("Deeper");
  expect(await listPresets()).toEqual([]);
  expect((await getStory(narrated)).story.voice).toBe("kokoro:am_onyx");
});
