/** Tidying and checking stories written by an AI, before a person sees them. */
import { FIRST_LINE, isPaid, partWords, storySchema, type Story } from "./story";
import { countWords } from "./words";

export type DraftRules = {
  /** Narrators to choose from, and the speed each one reads at. */
  narrators: { voice: string; speed?: number }[];
  voices: string[];
  backgrounds: string[];
  sounds: string[];
  music: string[];
  /** Settings that a series has fixed. */
  fixed?: Partial<Story>;
};

/** What the answer has to look like. Names can only come from the lists, so none can be made up. */
export function draftFormat({ narrators, voices, backgrounds, sounds, music, fixed }: DraftRules) {
  const text = { type: "string", minLength: 1 };
  const one = (values: string[]) => ({ type: "string", enum: values });
  const scene = {
    text, character: text,
    ...(sounds.length ? { sound: one(sounds), soundAt: one(["start", "end"]) } : {}),
    emphasis: { type: "array", items: text, maxItems: 2 }, breakAfter: { type: "boolean" },
  };
  const story = {
    // Thinking first makes a better story. It is thrown away.
    plan: text,
    title: text,
    ...(fixed?.voice ? {} : { voice: one(narrators.map((n) => n.voice)) }),
    characters: { type: "array", maxItems: 6, items: { type: "object", properties: { name: text, voice: one([...new Set([...voices, ...(fixed?.characters ?? []).map((c) => c.voice)])]) }, required: ["name", "voice"] } },
    ...(fixed?.background ? {} : { background: one(backgrounds) }),
    ...(music.length && !fixed?.music ? { music: one(music) } : {}),
    recap: text,
    scenes: { type: "array", minItems: 4, items: { type: "object", properties: scene, required: ["text"] } },
    hashtags: { type: "array", items: text, minItems: 3, maxItems: 5 },
  };
  return { type: "object", properties: story, required: Object.keys(story) };
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Dashes and dots used as pauses confuse the voices, and stray spaces the captions. */
const speakable = (s: string) => s.replace(/\s*(?:[—–]|\s-\s)\s*/g, ", ").replace(/\s*(?:…|\.{3,})/g, ".").replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\*+|_{2,}/g, "").replace(/,\s*(?=[.,!?])/g, "").replace(/\s+/g, " ").trim();

/** Turns the model's JSON into a story, putting right whatever has only one sensible answer. */
export function tidyDraft(json: any, rules: DraftRules): Story {
  const { fixed, voices } = rules;
  const voice = fixed?.voice ?? json.voice;
  const spoken = (Array.isArray(json.scenes) ? json.scenes : []).map((s: any) => ({ ...s, text: speakable(String(s?.text ?? "")) })).filter((s: any) => plain(s.text));
  const used = new Set(spoken.map((s: any) => s.character?.trim()));
  const taken = new Set([voice]);
  const characters = [...(fixed?.characters ?? []), ...(json.characters ?? [])]
    .map((c: any) => ({ name: String(c?.name ?? "").trim().slice(0, 40), voice: c?.voice }))
    .filter((c, i, all) => c.name && c.name.toLowerCase() !== "narrator" && used.has(c.name) && all.findIndex((x) => x.name === c.name) === i)
    .map((c) => {
      // Kokoro's names say whether a voice is a man's or a woman's: af_, bm_. Any other voice offered here is Adam.
      const kind = (v: string) => /^kokoro:.([fm])_/.exec(v)?.[1] ?? "m";
      const free = voices.filter((v) => !taken.has(v) && !isPaid(v));
      const own = taken.has(c.voice) ? (free.find((v) => kind(v) === kind(c.voice)) ?? free[0] ?? c.voice) : c.voice;
      taken.add(own);
      return { name: c.name, voice: own };
    });
  const names = new Set(characters.map((c) => c.name));
  const scenes = spoken.map((s: any, i: number) => {
    const words = new Set(s.text.split(/\s+/).map(plain));
    const character = s.character?.trim();
    return {
      text: s.text,
      ...(names.has(character) ? { character } : {}),
      ...(rules.sounds.includes(s.sound) ? { sound: s.sound, ...(s.soundAt === "end" ? { soundAt: "end" } : {}) } : {}),
      emphasis: (Array.isArray(s.emphasis) ? s.emphasis : []).flatMap((e: any) => String(e).split(/\s+/)).filter((e: string) => plain(e) && words.has(plain(e))).slice(0, 2),
      breakAfter: s.breakAfter === true && i < spoken.length - 1,
    };
  });
  const recap = speakable(String(json.recap ?? ""));
  return storySchema.parse({
    title: speakable(String(json.title ?? "")) || "Untitled story",
    voice,
    speed: fixed ? fixed.speed : rules.narrators.find((n) => n.voice === voice)?.speed,
    background: fixed?.background ?? json.background,
    music: fixed ? fixed.music : json.music,
    ...(fixed?.captions ? { captions: fixed.captions } : {}),
    ...(fixed?.split ? { split: fixed.split } : {}),
    ...(fixed?.series ? { series: fixed.series } : {}),
    ...(characters.length ? { characters } : {}),
    ...(plain(recap) ? { recap } : {}),
    hashtags: [...new Set([...(fixed?.hashtags ?? []), ...(json.hashtags ?? [])].map((t: any) => String(t).replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))].slice(0, 6),
    scenes: scenes.length ? scenes : [{ text: FIRST_LINE }],
  });
}

/** Words in each part, going by its part breaks. */
export function wordsPerPart(story: Story): number[] {
  const parts = [0];
  story.scenes.forEach((s, i) => {
    parts[parts.length - 1]! += countWords(s.text);
    if (s.breakAfter && i < story.scenes.length - 1) parts.push(0);
  });
  return parts;
}

/** What the writer should still put right, in words that both it and a person can act on. */
export function draftProblems(story: Story): string[] {
  const [from, to] = partWords(story.voice, story.speed);
  const parts = wordsPerPart(story);
  const problems = parts.flatMap((n, i) => {
    const which = parts.length > 1 ? `Part ${i + 1}` : "The story";
    if (n < from * 0.9) return [`${which} has ${n} words and needs ${from} to ${to}. Add new events or details, not padding.`];
    if (n > to * 1.15) return [`${which} has ${n} words and needs ${from} to ${to}. Cut it, or split it into two parts.`];
    return [];
  });
  const opening = countWords(story.scenes[0]!.text.split(/(?<=[.!?]["']?)\s/)[0]!);
  if (opening > 18) problems.push(`The first sentence has ${opening} words. Make it under 15.`);
  const odd = story.scenes.flatMap((s, i) => (/[\d$%&*_#/<>[\]{}()]/.test(s.text) ? [i + 1] : []));
  if (odd.length) problems.push(`Scene ${odd.slice(0, 5).join(", ")} has digits or symbols. Write them the way they are spoken.`);
  if (parts.length > 1 && !story.recap) problems.push("The recap is missing.");
  if (story.scenes.filter((s) => s.character).length > story.scenes.length / 2) problems.push("Characters say more than half of the scenes. Let the narrator carry the story.");
  return problems;
}
