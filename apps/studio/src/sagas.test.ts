import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { storySchema } from "@vd/core";
import { beforeAll, expect, test } from "vitest";

// Before the database is opened, so the real one is never touched.
process.env.DATABASE_URL = `file:${path.join(mkdtempSync(path.join(tmpdir(), "vd-")), "test.sqlite")}`;
const { prepareDatabase } = await import("@vd/db/migrate");
const { createStory, deleteStory } = await import("@vd/db");
const { addPrompt, createSaga, deleteSaga, episodesOf, getSaga, openSaga, sagasOf } = await import("@vd/db/sagas");
const { episodeMaterial, materialFor, nameFrom, placeOf, remixMaterial, sagaCommand, whenSaga } = await import(
  "./sagas"
);
const { whichOne } = await import("./requests");
beforeAll(() => prepareDatabase());

const say = async (chatId: number, id: string, text: string, outcome = "") => {
  const place = await placeOf({ chatId, chatTitle: "Friends", text });
  if (!place.remix) await addPrompt({ id, sagaId: place.sagaId!, fromName: "Dave", text, storySlug: null, outcome });
  return place;
};
const admin = async (chatId: number, typed: string, on = true) =>
  (await sagaCommand(typed, chatId, async () => "Friends", on))!;

test("each chat gets a saga of its own, and later requests add to it", async () => {
  const first = await say(1, "1a", "The toaster is jealous of the microwave!");
  expect(await say(1, "1b", "the microwave runs for mayor")).toEqual(first);
  const other = await say(2, "2a", "a haunted fridge");
  expect(other.sagaId).not.toBe(first.sagaId);
  expect(await getSaga(first.sagaId!)).toMatchObject({
    name: "The toaster is jealous of the microwave",
    prompts: [{ id: "1a" }, { id: "1b" }],
  });
});

test("the admin starts, loads, renames and undoes, but only in the same chat", async () => {
  await say(3, "3a", "old one");
  expect(await admin(3, "saga new Toaster Wars: The Toaster rules the kitchen")).toMatchObject({ ok: true });
  const [open] = await sagasOf(3);
  expect(open).toMatchObject({ name: "Toaster Wars", context: "The Toaster rules the kitchen", chatTitle: "Friends" });
  expect((await say(3, "3b", "a spoon")).sagaId).toBe(open!.id);

  expect((await admin(3, "saga new toaster wars")).ok).toBe(false);
  expect((await admin(3, "saga load OLD ONE")).text).toBe("old one goes on. The next .story is episode 2.");
  expect((await sagasOf(3))[0]!.name).toBe("old one");
  expect((await admin(3, "saga list")).text).toBe("old one, 1 episode (open)\nToaster Wars, 1 episode");
  expect((await admin(4, "saga load old one")).ok).toBe(false);

  expect((await admin(3, "saga undo")).text).toBe('Taken out of old one: "old one". It has 0 episodes now.');
  expect((await admin(3, "saga undo")).ok).toBe(false);
  expect((await admin(3, "saga rename Toaster Wars")).ok).toBe(false);
  expect((await admin(3, "SAGA rename Spoon Wars", false)).text).toContain("Spoon Wars");
  expect((await admin(3, "saga new Later", false)).text).toContain("Saga mode is off");
  expect((await admin(3, "saga explode")).ok).toBe(false);
  // These belong to the settings.
  for (const typed of ["saga on", "saga OFF", "kind bean", "sagas", ""])
    expect(await sagaCommand(typed, 3, async () => null, true)).toBeNull();
});

test("only a bare remix, or one with the name of a saga, ruins it", async () => {
  await say(5, "5a", "socks");
  await admin(5, "saga new Shoes");
  const [shoes, socks] = await sagasOf(5);
  const place = (text: string) => placeOf({ chatId: 5, chatTitle: "Friends", text });
  expect(await place("remix")).toEqual({ sagaId: shoes!.id, remix: true });
  expect(await place("Remix SOCKS ")).toEqual({ sagaId: socks!.id, remix: true });
  expect(await place("remix of my uncle's wedding song")).toEqual({ sagaId: shoes!.id, remix: false });
  expect(await placeOf({ chatId: 6, chatTitle: "New", text: "remix" })).toEqual({ sagaId: null, remix: true });
  expect(await sagasOf(6)).toEqual([]);
});

const story = (title: string, voice = "kokoro:af_heart") =>
  storySchema.parse({
    title,
    voice: "kokoro:am_michael",
    speed: 0.85,
    characters: [{ name: "Mayor", voice }],
    scenes: [{ text: "It began." }, { text: "I am the mayor now.", character: "Mayor" }],
  });

test("the next episode knows what happened and who was there", async () => {
  const { id } = await createSaga({ chatId: 7, chatTitle: null, name: "Kitchen", context: "The fridge is king." });
  const slug = await createStory(story("Votes"), true);
  await addPrompt({
    id: "7a",
    sagaId: id,
    fromName: "Dave",
    text: "an election",
    storySlug: slug,
    outcome: "I voted twice.",
  });
  const { section, fixed } = await materialFor((await getSaga(id))!, false);
  for (const words of [
    'episode 2 of "Kitchen"',
    "The fridge is king.",
    "an election",
    "I voted twice.",
    'Mayor: "I am the mayor now."',
  ])
    expect(section).toContain(words);
  // Whoever asked would end up in the story.
  expect(section).not.toContain("Dave");
  expect(fixed).toMatchObject({ voice: "kokoro:am_michael", speed: 0.85, characters: [{ name: "Mayor" }] });
  // Nobody is asked before these are made, so nothing in them may cost money.
  const paid = episodeMaterial((await getSaga(id))!, [{ ...story("Paid", "elevenlabs:x"), voice: "elevenlabs:y" }]);
  expect(paid.fixed).toBeUndefined();
  await deleteStory(slug);
  expect(await episodesOf((await getSaga(id))!)).toEqual([]);
  expect((await getSaga(id))!.prompts).toHaveLength(1);
});

test("a long saga still leaves room to write, and keeps the newest lines", async () => {
  const { id } = await createSaga({ chatId: 8, chatTitle: null, name: "Long", context: "c".repeat(2000) });
  for (let i = 1; i <= 60; i++)
    await addPrompt({
      id: `8-${i}`,
      sagaId: id,
      fromName: "D",
      text: `line${i}. ${"word ".repeat(300)}`,
      storySlug: null,
      outcome: "x".repeat(600),
    });
  const saga = (await getSaga(id))!;
  const long = {
    ...story("Long"),
    scenes: Array.from({ length: 60 }, () => story("a").scenes[0]!).map((s) => ({ ...s, text: "y".repeat(200) })),
  };
  const { section } = episodeMaterial(saga, [long]);
  expect(section.length).toBeLessThan(9500);
  expect(section).toContain("line60.");
  const remix = remixMaterial(saga, [long], {} as never);
  expect(remix.section.length + remix.reminder.length).toBeLessThan(9500);
});

test("a remix collides pieces, and differs from the last one", async () => {
  const { id } = await createSaga({ chatId: 9, chatTitle: null, name: "Mess" });
  for (const text of ["a toaster", "an election", "a cat"])
    await addPrompt({ id: `9${text}`, sagaId: id, fromName: "D", text, storySlug: null, outcome: "" });
  const { section, reminder, style, fixed } = await materialFor((await getSaga(id))!, true);
  for (const text of ["a toaster", "an election", "a cat"]) expect(section).toContain(text);
  expect(reminder).toMatch(/A is: /);
  expect(style?.name).toBe("Remix");
  expect(fixed).toBeUndefined();
  const saga = (await getSaga(id))!;
  const all = new Set(Array.from({ length: 20 }, () => remixMaterial(saga, [], style!).section));
  expect(all.size).toBeGreaterThan(5);
});

test("the caption says which episode it is", async () => {
  const { id } = await createSaga({ chatId: 10, chatTitle: null, name: "Kitchen" });
  await addPrompt({ id: "10a", sagaId: id, fromName: "D", text: "a", storySlug: null, outcome: "" });
  const saga = (await getSaga(id))!;
  expect(whichOne(saga, { id: "10a", remix: false }, 1, 1)).toBe(" (Kitchen, episode 1)");
  expect(whichOne(saga, { id: "10a", remix: false }, 2, 3)).toBe(" (Kitchen, episode 1, part 2/3)");
  expect(whichOne(saga, { id: "new", remix: true }, 1, 1)).toBe(" (A remix of Kitchen)");
  expect(whichOne(null, { id: "x", remix: false }, 1, 2)).toBe(" (Part 1/2)");
  expect(whichOne(null, { id: "x", remix: false }, 1, 1)).toBe("");
  await deleteSaga(id);
  expect(await getSaga(id)).toBeNull();
  await expect(openSaga(id)).rejects.toThrow("no longer exists");
});

test("names a saga after its first line", () => {
  expect(nameFrom("“My uncle” buys a boat, and then the boat buys him back.\nmore")).toBe(
    "My uncle buys a boat, and then the boat",
  );
  expect(nameFrom("!!!")).toBe("Untitled saga");
});

test("the story prompt only talks about sagas in one", () => {
  const prompt = readFileSync(path.resolve(import.meta.dirname, "../../../prompts/story.md"), "utf8");
  const [on, off] = [whenSaga(prompt, true), whenSaga(prompt, false)];
  for (const text of [on, off]) expect(text).not.toMatch(/\{\{[#/]/);
  expect(off).not.toMatch(/saga/i);
  expect(on.match(/^- .*(saga|earlier)/gim)!.length).toBeGreaterThan(4);
});

test("every part is reminded of what happened before", async () => {
  const { id } = await createSaga({
    chatId: 11,
    chatTitle: null,
    name: "Stairs",
    context: "Bertil has one good chair.",
  });
  const reminder = async () => (await materialFor((await getSaga(id))!, false)).reminder;
  expect(await reminder()).toContain("Bertil has one good chair.");
  await addPrompt({
    id: "11a",
    sagaId: id,
    fromName: "D",
    text: "rent",
    storySlug: null,
    outcome: "The priest owns the third step.",
  });
  expect(await reminder()).toContain("The priest owns the third step.");
});
