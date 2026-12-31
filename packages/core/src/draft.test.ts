import { expect, test } from "vitest";
import {
  cutToFit,
  draftProblems,
  partFormat,
  planFormat,
  scenesOf,
  telegramSettingsSchema,
  tidyDraft,
  wordsPerPart,
  type DraftRules,
} from "./draft";
import { ADAM, nextEpisode, partWords, storyJsonSchema, storySchema } from "./story";

const rules: DraftRules = {
  narrators: [
    { voice: "kokoro:af_heart", speed: 0.75 },
    { voice: "kokoro:bm_daniel", speed: 1 },
  ],
  voices: [ADAM, "kokoro:bm_daniel", "kokoro:am_wren", "kokoro:bf_emma"],
  backgrounds: ["nebula.mp4"],
  sounds: ["knock.wav"],
  music: ["calm.ogg"],
};
const json = {
  plan: "secret",
  title: "The Door — Below",
  voice: "kokoro:bm_daniel",
  background: "nebula.mp4",
  music: "calm.ogg",
  recap: "Something knocks.",
  hashtags: ["#sci fi", "space"],
  characters: [
    { name: "Captain", voice: "kokoro:bm_daniel" },
    { name: "Narrator", voice: ADAM },
    { name: "Silent", voice: "kokoro:bf_emma" },
  ],
  scenes: [
    {
      text: "The door knocked — from outside…",
      character: "Narrator",
      sound: "knock.wav",
      soundAt: "end",
      emphasis: ["knocked", "missing"],
      breakAfter: true,
    },
    { text: "“Do not open it.”", character: "Captain", sound: "made-up.wav" },
    { text: " — " },
    { text: "I opened it.", character: "Nobody", breakAfter: true },
  ],
};

test("a draft is tidied into a story that can be saved", () => {
  const story = tidyDraft(json, rules);
  expect(storyJsonSchema.parse(story)).toEqual(story);
  expect(story).toMatchObject({
    title: "The Door, Below",
    speed: 1,
    hashtags: ["scifi", "space"],
    characters: [{ name: "Captain", voice: "kokoro:am_wren" }],
  });
  expect(story.scenes.map((s) => [s.text, s.character, s.sound, s.breakAfter])).toEqual([
    ["The door knocked, from outside.", undefined, "knock.wav", true],
    ['"Do not open it."', "Captain", undefined, false],
    ["I opened it.", undefined, undefined, false],
  ]);
  expect(story.scenes[0]!.emphasis).toEqual(["knocked"]);
  expect(wordsPerPart(story)).toEqual([5, 7]);
  expect(JSON.stringify(story)).not.toContain("secret");
});

test("a series keeps its cast, voice and number", () => {
  const last = storySchema.parse({
    title: "One",
    voice: ADAM,
    speed: 1,
    background: "ice",
    characters: [{ name: "Cap", voice: "kokoro:am_voss" }],
    series: { name: "Night", episode: 1 },
    captions: "box",
    hashtags: ["night"],
    scenes: [{ text: "Hi." }],
  });
  const fixed = nextEpisode(last, 2);
  expect(Object.keys(planFormat({ ...rules, fixed }).properties)).not.toContain("voice");
  const story = tidyDraft(
    { ...json, scenes: [{ text: "Hello there.", character: "Cap" }, { text: "He left." }] },
    { ...rules, fixed },
  );
  expect(story).toMatchObject({
    voice: ADAM,
    speed: 1,
    background: "ice",
    captions: "box",
    series: { name: "Night", episode: 2 },
    characters: [{ name: "Cap", voice: "kokoro:am_voss" }],
  });
  expect(story.music).toBeUndefined();
});

test("speakers written into the text become characters, and repeated lines go", () => {
  const line = "I was watching the monitor when the airlock door failed to cycle.";
  const story = tidyDraft(
    {
      ...json,
      scenes: [
        { text: line },
        { text: "Captain: Let me out of here." },
        { text: line },
        { text: "Captain:" },
        { text: "breakAfter" },
      ],
    },
    rules,
  );
  expect(story.scenes.map((s) => [s.text, s.character])).toEqual([
    [line, undefined],
    ["Let me out of here.", "Captain"],
  ]);
});

test("a plan can't have more parts than allowed", () => {
  const sizes = (maxParts?: number) => {
    const { minItems, maxItems } = planFormat({ ...rules, maxParts }).properties.parts as {
      minItems: number;
      maxItems: number;
    };
    return [minItems, maxItems];
  };
  expect([sizes(), sizes(3), sizes(1)]).toEqual([
    [2, 4],
    [2, 3],
    [1, 1],
  ]);
});

test("problems name what to fix", () => {
  const problems = draftProblems(tidyDraft({ ...json, scenes: [{ text: "We lost 40 people." }] }, rules)).join(" ");
  expect(problems).toMatch(/has 4 words and needs/);
  expect(problems).toMatch(/Scene 1 has digits/);
});

test("Telegram settings saved before there were backgrounds and styles still count", () => {
  expect(telegramSettingsSchema.parse({ paused: true, maxParts: 1 })).toEqual({
    paused: true,
    maxParts: 1,
    maxSeconds: 90,
    cut: true,
    maxLetters: null,
    maxHours: 12,
    caption: "{name} asked for this: {title}",
    sagas: false,
    chaos: false,
    sorry: "That one didn't work out, sorry.",
    background: null,
    narrator: null,
    style: "any",
    ai: "local",
  });
});

test("a speaker's name is not a line", () => {
  const scenes = [
    { text: "The door opened slowly." },
    { text: "Captain", character: "Captain" },
    { text: "Pilot", character: "Captain" },
    { text: "Run.", character: "Captain" },
    { text: "Captain", character: "Narrator" },
  ];
  expect(tidyDraft({ ...json, scenes }, rules).scenes.map((s) => s.text)).toEqual([
    "The door opened slowly.",
    "Run.",
    "Captain",
  ]);
});

test("a part that is too long loses scenes from its middle", () => {
  const scene = (i: number, more = {}) => ({
    text: `Scene ${"word ".repeat(18)}${String.fromCharCode(97 + i)}.`,
    ...more,
  });
  const long = Array.from({ length: 24 }, (_, i) =>
    scene(i, i === 11 ? { emphasis: ["word"] } : i === 23 ? { breakAfter: true } : {}),
  );
  const story = storySchema.parse({
    title: "Long",
    voice: "kokoro:af_heart",
    speed: 0.95,
    scenes: [...long, { text: "It was short." }],
  });
  const cut = cutToFit(story, 90);
  const [first, second] = wordsPerPart(cut);
  expect(first).toBeLessThanOrEqual(230);
  expect(first).toBeGreaterThan(200);
  expect(second).toBe(3);
  for (const i of [0, 1, 11, 21, 22, 23]) expect(cut.scenes).toContainEqual(story.scenes[i]);
  expect(cutToFit(cut, 90)).toEqual(cut);
});

test("the last part can't leave out the ending", () => {
  expect(partFormat(rules, [], 10, true).required).toEqual(["scenes", "ending", "sounds"]);
  expect(partFormat(rules, [], 10).required).toEqual(["scenes", "sounds"]);
});

test("what is told about a character goes to the narrator", () => {
  const who = (text: string) =>
    tidyDraft({ ...json, scenes: [{ text: "It began." }, { text, character: "Captain" }] }, rules).scenes[1]!.character;
  for (const told of [
    "Captain roared and grabbed the cat.",
    "The captain stepped forward and hissed.",
    "He shouted that he had forged my name.",
    "She revealed she had been married to him.",
    "He grabbed the microphone and left.",
  ])
    expect(who(told)).toBeUndefined();
  for (const said of [
    "I forged the will.",
    "She was married to me for two years.",
    "Captain, they call me, and I hate it.",
    "You never loved the dog!",
  ])
    expect(who(said)).toBe("Captain");
});

test("sounds go only where their words are, and never on what a character says", () => {
  const scenes = scenesOf({
    scenes: [{ narrator: "Someone knocked on the door.", reply: { character: "Captain", says: "Do not open it." } }],
    ending: [{ narrator: "I opened it." }],
    sounds: [
      { words: "Do not open it", sound: "knock.wav" },
      { words: "I opened it", sound: "knock.wav" },
      { words: "knocked on the door", sound: "knock.wav" },
      { words: "Someone knocked", sound: "knock.wav" },
    ],
  });
  expect(scenes).toEqual([
    { text: "Someone knocked on the door.", sound: "knock.wav", soundAt: "start" },
    { character: "Captain", text: "Do not open it." },
    { text: "I opened it." },
  ]);
});

test("lines that were spoken by the wrong voice in real videos are told by the narrator", () => {
  const characters = [
    { name: "Julian", voice: "kokoro:bm_daniel" },
    { name: "Beatrice", voice: "kokoro:bf_emma" },
  ];
  const scenes = [
    { text: "He shouted that he had forged the grandfather's will to erase my name completely.", character: "Julian" },
    { text: "She revealed she had been married to Julian in secret for two years.", character: "Beatrice" },
    { text: "Julian roared and grabbed a neighbor's prize-winning Persian cat by its tail.", character: "Julian" },
    { text: "He grabbed the microphone and shouted his secret to the entire wedding party.", character: "Julian" },
    { text: "I never intended to marry you, you foolish girl.", character: "Julian" },
  ];
  expect(tidyDraft({ ...json, characters, scenes }, rules).scenes.map((s) => s.character)).toEqual([
    undefined,
    undefined,
    undefined,
    undefined,
    "Julian",
  ]);
});

test("leaves out the marks a model puts around a word", () => {
  const scenes = [{ text: "I asked if it was nut, or _NUT_, or **nut**." }];
  expect(tidyDraft({ ...json, scenes }, rules).scenes[0]!.text).toBe("I asked if it was nut, or NUT, or nut.");
});

test("a part gets as long as asked for", () => {
  const most = (seconds?: number) => partWords("kokoro:af_bella", 0.95, seconds)[1];
  expect([30, 60, 180, 300].map(most)).toEqual([70, 150, 460, 770]);
  expect(most()).toBe(300);
});

test("half a minute has room for fewer scenes", () => {
  const scenes = Array.from({ length: 6 }, (_, i) => ({ text: `${i} ${"word ".repeat(15)}` }));
  const story = storySchema.parse({ title: "T", voice: "kokoro:af_bella", speed: 0.95, scenes });
  const left = (seconds: number) => cutToFit(story, seconds).scenes.map((s) => s.text[0]);
  expect(left(30).at(0) + left(30).slice(-2).join("")).toBe("045");
  expect(left(30).length).toBeLessThan(5);
  expect(left(60)).toHaveLength(6);
});

test("a line that mentions a sound gets it, also when the model picks another or none", () => {
  const scenes = [{ narrator: "It was late." }, { narrator: "The phone rang. Then the window broke." }];
  const sounds = ["knock.wav", "glass-breaking.ogg", "phone-ringing.ogg"];
  const got = (wanted: object[]) => scenesOf({ scenes, sounds: wanted }, sounds).map((s) => s.sound);
  expect(got([])).toEqual([undefined, "glass-breaking.ogg"]);
  expect(got([{ words: "The phone rang", sound: "phone-ringing.ogg" }])).toEqual([undefined, "phone-ringing.ogg"]);
  expect(got([{ words: "It was late", sound: "knock.wav" }])).toEqual([undefined, "glass-breaking.ogg"]);
  expect(scenesOf({ scenes: [{ narrator: "It was late." }] }, sounds)[0]!.sound).toBeUndefined();
});

test("a character who gets stuck says a line only once", () => {
  const stuck = { text: "I refuse to be used.", character: "Captain" };
  const scenes = [{ text: "It began." }, stuck, { text: "Silence." }, stuck, { text: "It ended." }];
  expect(tidyDraft({ ...json, scenes }, rules).scenes.map((s) => s.text)).toEqual([
    "It began.",
    "I refuse to be used.",
    "Silence.",
    "It ended.",
  ]);
});

test("a character with the name of a preset gets its voice, unless the narrator has it", () => {
  const presets = [{ name: "captain", voice: "kokoro:am_wren" }];
  expect(tidyDraft(json, { ...rules, presets }).characters).toEqual([
    { name: "Captain", voice: "kokoro:am_wren", preset: "captain" },
  ]);
  const taken = tidyDraft(json, { ...rules, presets: [{ name: "Captain", voice: json.voice }] });
  expect(taken.characters![0]!.voice).not.toBe(json.voice);
  expect(taken.characters![0]).not.toHaveProperty("preset");
});
