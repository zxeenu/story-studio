/** Tidying and checking stories written by an AI, before a person sees them. */
import { aiSchema } from "./ai";
import { FIRST_LINE, isPaid, partWords, soundIn, storySchema, type Story } from "./story";
import { countWords } from "./words";
import { z } from "zod";

export type DraftRules = {
  /** Narrators to choose from, and the speed each one reads at. */
  narrators: { voice: string; speed?: number }[];
  voices: string[];
  backgrounds: string[];
  sounds: string[];
  music: string[];
  /** The most parts a story may have. Left out, up to 4. */
  maxParts?: number;
  /** About how long a part lasts, at most. Left out, parts are 75 to 95 seconds, give or take. */
  maxSeconds?: number | null;
  /** Characters with one of these names get that voice, whatever the writer picked. */
  presets?: { name: string; voice: string }[];
  /** Settings that a series has fixed. The speed and the music only count along with the voice. */
  fixed?: Partial<Story>;
};

const text = { type: "string", minLength: 1 };
const one = (values: string[]) => ({ type: "string", enum: values });
const whole = (properties: Record<string, object>, required = Object.keys(properties)) => ({
  type: "object",
  properties,
  required,
});

export const MAX_PARTS = 4;
export const USUAL_STYLE = "any";
/** For the stories people ask for in a Telegram chat. */
export const telegramSettingsSchema = z.strictObject({
  /** Leave new requests waiting. Ones already started are finished. */
  paused: z.boolean(),
  maxParts: z.number().int().min(1).max(MAX_PARTS),
  /** About how long each part lasts. Null for the usual length, which is never cut. */
  maxSeconds: z.number().int().min(30).max(300).nullable().default(90),
  /** Leave scenes out of the middle of a part that is still too long. */
  cut: z.boolean().default(true),
  /** How much of a request is used, in letters. Null for all that Sprentor passes on. */
  maxLetters: z.number().int().min(50).max(4000).nullable().default(null),
  /** Older requests are neither made nor posted. Sprentor gives up after 12 hours. */
  maxHours: z.number().int().min(1).max(12).default(12),
  /** Posted with each video, and when there won't be one, after a robot. {name} and {title} are filled in. */
  caption: z.string().trim().min(1).max(300).default("{name} asked for this: {title}"),
  /** Left empty, nothing is said. */
  sorry: z.string().trim().max(300).default("That one didn't work out, sorry."),
  /** Shown behind every scene of these stories, and kept from the story writer for others. Null lets the writer choose. */
  background: z.string().min(1).nullable().default(null),
  /** Who tells these stories. Only free voices, as nobody is asked before they are made. Null lets the writer choose. */
  narrator: z
    .string()
    .regex(/^kokoro:[\w-]+$/)
    .nullable()
    .default(null),
  /** One of the files in prompts/styles, without `.md`. */
  style: z.string().min(1).default(USUAL_STYLE),
  /** Who writes them. The model on this computer takes over when Claude can't. */
  ai: aiSchema.default("local"),
  /** Saga mode: each request goes on with the story its chat is telling, in place of starting a new one. */
  sagas: z.boolean().default(false),
  /** Every request gets a random kind, background, speed and sounds, whatever the settings above say. */
  chaos: z.boolean().default(false),
});
export type TelegramSettings = z.infer<typeof telegramSettingsSchema>;

const eventsIn = (seconds?: number | null) =>
  !seconds || (seconds > 45 && seconds <= 120)
    ? { minItems: 4, maxItems: 7 }
    : seconds <= 45
      ? { minItems: 2, maxItems: 4 }
      : { minItems: 7, maxItems: 12 };

/** What the plan has to look like. Names can only come from the lists, so none can be made up. */
export const planFormat = ({
  narrators,
  voices,
  backgrounds,
  music,
  fixed,
  maxParts = MAX_PARTS,
  maxSeconds,
}: DraftRules) =>
  whole({
    // Thinking first makes a better story. It is thrown away.
    plan: text,
    // Before the parts, so they lead up to it.
    ending: text,
    title: text,
    ...(fixed?.voice ? {} : { voice: one(narrators.map((n) => n.voice)) }),
    characters: {
      type: "array",
      maxItems: 3,
      items: whole({
        name: text,
        voice: one([...new Set([...voices, ...(fixed?.characters ?? []).map((c) => c.voice)])]),
      }),
    },
    ...(fixed?.background ? {} : { background: one(backgrounds) }),
    ...(music.length && !fixed?.music ? { music: one(music) } : {}),
    recap: text,
    hashtags: { type: "array", items: text, minItems: 3, maxItems: 5 },
    parts: {
      type: "array",
      minItems: Math.min(2, maxParts),
      maxItems: maxParts,
      items: whole({
        // There is no room for more in half a minute, and too few for five.
        events: { type: "array", items: text, ...eventsIn(maxSeconds) },
        stopsOn: text,
      }),
    },
  });

/** What a model may suggest for a part. Only the first that fits is used. */
const MAX_SOUNDS = 3;
/** One part of the story. A small model stops far too early, so it can't finish before it has written enough scenes. */
export const partFormat = ({ sounds, maxSeconds }: DraftRules, speakers: string[], scenes: number, last = false) => {
  const emphasis = { type: "array", items: text, maxItems: 2 };
  // Speech has a field of its own, or narration ends up in a character's mouth. It only ever follows the narrator, or a character talks all the time.
  const scene = whole(
    {
      narrator: text,
      emphasis,
      ...(speakers.length ? { reply: whole({ character: one(speakers), says: text }) } : {}),
    },
    ["narrator"],
  );
  return whole({
    scenes: { type: "array", minItems: scenes, maxItems: scenes + (maxSeconds ? 2 : 8), items: scene },
    // On its own, because a model that runs out of scenes would stop before the story ends.
    ...(last ? { ending: { type: "array", minItems: 1, maxItems: 2, items: scene } } : {}),
    // Chosen last and with the words they belong to, or a small model puts one on every other scene.
    ...(sounds.length
      ? {
          sounds: {
            type: "array",
            maxItems: MAX_SOUNDS,
            items: whole({ words: text, sound: one(sounds) }),
          },
        }
      : {}),
  });
};

/** What a model sent back. It's asked to keep to a format, but nothing in it can be counted on. */
type Loose = Record<string, unknown>;
const loose = (value: unknown): Loose => (typeof value === "object" && value !== null ? (value as Loose) : {});
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const trimmed = (value: unknown) => String(value ?? "").trim();

/**
 * The scenes in an answer that fits `partFormat`, written the way a story has them. One of them gets a sound at most:
 * where the model wants it, if the line mentions what makes a sound, or else on the first line that does.
 */
export function scenesOf(json: Loose, sounds: string[] = []): Loose[] {
  const scenes = [...list(json.scenes), ...list(json.ending)]
    .map(loose)
    .flatMap(({ narrator, reply, ...s }): Loose[] => {
      const { character, says } = loose(reply);
      return [{ ...s, text: narrator }, ...(says ? [{ character, text: says }] : [])];
    });
  const told = scenes.filter((s) => !s.character);
  const wanted = list(json.sounds)
    .map(loose)
    .flatMap(({ words, sound }) => {
      const quote = plain(String(words ?? ""));
      const scene = quote.length > 3 ? told.find((s) => plain(String(s.text)).includes(quote)) : undefined;
      return scene ? [{ scene, options: [String(sound), ...sounds] }] : [];
    });
  for (const { scene, options } of [...wanted, ...told.map((scene) => ({ scene, options: sounds }))]) {
    const sound = options.find((name) => soundIn(String(scene.text), name));
    if (!sound) continue;
    Object.assign(scene, { sound, soundAt: soundIn(String(scene.text), sound) });
    // One is an event. More are noise.
    break;
  }
  return scenes;
}

const ABOUT_SPEAKING =
  /^(he|she|they)\s+(\w+\s+)?(said|says|told|tells|claimed|shouted|screamed|yelled|revealed|admitted|confessed|announced|explained|whispered|replied|answered|declared|bragged|insisted|demanded|laughed|shrieked|roared|hissed|cried)\b/i;
/** "Julian roared and left" is told about Julian, so it isn't something Julian says. */
function isTold(line: string, character: string) {
  const name = character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    new RegExp(`^(the\\s+)?${name}(['’]s)?\\s+\\p{L}`, "iu").test(line) ||
    ABOUT_SPEAKING.test(line) ||
    (/^(he|she)\s/i.test(line) && !/\b(i|me|my|mine|you|your|we|us|our)\b/i.test(line))
  );
}

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
/** Dashes and dots used as pauses confuse the voices, and stray spaces the captions. */
const speakable = (s: string) =>
  s
    .replace(/\s*(?:[—–]|\s-\s)\s*/g, ", ")
    .replace(/\s*(?:…|\.{3,})/g, ".")
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[*_]+/g, "")
    .replace(/,\s*(?=[.,!?])/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Turns the model's JSON into a story, putting right whatever has only one sensible answer. */
export function tidyDraft(json: Loose, rules: DraftRules): Story {
  const { fixed, voices } = rules;
  const voice = fixed?.voice ?? json.voice;
  const said = new Set<string>();
  const cast = list(json.characters).map(loose);
  const spoken = list(json.scenes)
    .map(loose)
    .map((s): Loose & { character: string; text: string } => {
      // Some models put the speaker in the text, as in a script.
      const label = cast
        .map((c) => trimmed(c.name))
        .find((n) => n && trimmed(s.text).toLowerCase().startsWith(`${n.toLowerCase()}:`));
      return {
        ...s,
        character: label ?? trimmed(s.character),
        text: speakable(trimmed(s.text).slice(label ? label.length + 1 : 0)),
      };
    })
    .filter((s) => {
      // They also like to start every part with the same line.
      const words = plain(s.text);
      // A character gets stuck on much shorter ones.
      const again = words.length > (s.character ? 12 : 30) && said.has(words);
      said.add(words);
      // A speaker's name can end up as a line of its own, just before what they say.
      if (
        s.character &&
        plain(s.character) !== "narrator" &&
        (/^\p{L}+:?$/u.test(s.text) || words === plain(s.character))
      )
        return false;
      // Now and then the name of a field ends up as a line.
      return words && !again && !/^(breakafter|soundat|emphasis|character|narrator|text|scenes?|stopson)$/.test(words);
    });
  // Better in the narrator's voice than someone talking about themselves by name.
  for (const s of spoken) if (s.character && isTold(s.text, s.character)) s.character = "";
  const used = new Set(spoken.map((s) => s.character));
  const taken = new Set([voice]);
  const characters = [...(fixed?.characters ?? []), ...cast]
    .map((c) => {
      const name = trimmed(c.name).slice(0, 40);
      const own = fixed?.characters?.some((x) => x.name === name)
        ? undefined
        : rules.presets?.find((p) => p.name.toLowerCase() === name.toLowerCase());
      return { name, voice: own?.voice ?? c.voice, preset: own?.name ?? (c as { preset?: string }).preset };
    })
    .filter(
      (c, i, all) =>
        c.name &&
        c.name.toLowerCase() !== "narrator" &&
        used.has(c.name) &&
        all.findIndex((x) => x.name === c.name) === i,
    )
    .map((c) => {
      // Kokoro's names say whether a voice is a man's or a woman's: af_, bm_. Any other voice offered here is Adam.
      const kind = (v: unknown) => /^kokoro:.([fm])_/.exec(String(v))?.[1] ?? "m";
      const free = voices.filter((v) => !taken.has(v) && !isPaid(v));
      const own = taken.has(c.voice) ? (free.find((v) => kind(v) === kind(c.voice)) ?? free[0] ?? c.voice) : c.voice;
      taken.add(own);
      return { name: c.name, voice: own, ...(c.preset && own === c.voice ? { preset: c.preset } : {}) };
    });
  const names = new Set(characters.map((c) => c.name));
  const scenes = spoken.map((s, i) => {
    const words = new Set(s.text.split(/\s+/).map(plain));
    return {
      text: s.text,
      ...(names.has(s.character) ? { character: s.character } : {}),
      ...(rules.sounds.some((name) => name === s.sound)
        ? { sound: s.sound, ...(s.soundAt === "end" ? { soundAt: "end" } : {}) }
        : {}),
      emphasis: list(s.emphasis)
        .flatMap((e) => String(e).split(/\s+/))
        .filter((e) => plain(e) && words.has(plain(e)))
        .slice(0, 2),
      breakAfter: s.breakAfter === true && i < spoken.length - 1,
    };
  });
  const recap = speakable(String(json.recap ?? ""));
  return storySchema.parse({
    title: speakable(String(json.title ?? "")) || "Untitled story",
    voice,
    ...(fixed?.voice && fixed.preset ? { preset: fixed.preset } : {}),
    speed: fixed?.voice ? fixed.speed : rules.narrators.find((n) => n.voice === voice)?.speed,
    background: fixed?.background ?? json.background,
    music: fixed?.voice ? fixed.music : json.music,
    ...(fixed?.cast ? { cast: fixed.cast } : {}),
    ...(fixed?.captions ? { captions: fixed.captions } : {}),
    ...(fixed?.split ? { split: fixed.split } : {}),
    ...(fixed?.series ? { series: fixed.series } : {}),
    ...(characters.length ? { characters } : {}),
    ...(plain(recap) ? { recap } : {}),
    hashtags: [
      ...new Set(
        [...(fixed?.hashtags ?? []), ...list(json.hashtags)]
          .map((t) => String(t).replace(/[^\p{L}\p{N}_]/gu, ""))
          .filter(Boolean),
      ),
    ].slice(0, 6),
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

/**
 * Leaves scenes out of the middle of every part that would last longer than `maxSeconds`. The opening and the ending
 * stay, and scenes with a sound, red words or a character, or that lead up to a character, go last, because they matter most.
 */
export function cutToFit(story: Story, maxSeconds: number): Story {
  const [, most] = partWords(story.voice, story.speed, maxSeconds);
  // The scenes at the start and the end that always stay. Half a minute has no room for as many.
  const [first, final] = maxSeconds <= 45 ? [1, 2] : [2, 3];
  const parts: Story["scenes"][] = [[]];
  story.scenes.forEach((s, i) => {
    parts.at(-1)!.push(s);
    if (s.breakAfter && i < story.scenes.length - 1) parts.push([]);
  });
  const scenes = parts.flatMap((part, i) => {
    // The recap is read out before every part after the first.
    const room = most - (i && story.recap ? countWords(story.recap) : 0);
    const kept = part.map((scene, at) => ({ scene, at }));
    const matters = ({ scene: s, at }: { scene: Story["scenes"][number]; at: number }) =>
      Number(!!s.character || !!part[at + 1]?.character) * 2 + Number(!!s.sound) + Number(s.emphasis.length > 0);
    const words = () => kept.reduce((n, { scene }) => n + countWords(scene.text), 0);
    while (words() > room && kept.length > first + final + (maxSeconds <= 45 ? 0 : 1)) {
      // Of the ones that matter least, the one with the fewest holes around it, so no whole passage disappears.
      const free = kept.slice(first, -final);
      const least = Math.min(...free.map(matters));
      const hole = (k: { at: number }) => {
        const n = kept.findIndex((x) => x.at === k.at);
        return kept[n + 1]!.at - kept[n - 1]!.at;
      };
      const out = free.filter((k) => matters(k) === least).reduce((a, b) => (hole(b) < hole(a) ? b : a));
      kept.splice(
        kept.findIndex((x) => x.at === out.at),
        1,
      );
    }
    return kept.map(({ scene }) => scene);
  });
  return { ...story, scenes };
}

/** What the writer should still put right, in words that both it and a person can act on. */
export function draftProblems(story: Story, maxSeconds?: number | null): string[] {
  const [from, to] = partWords(story.voice, story.speed, maxSeconds);
  const parts = wordsPerPart(story);
  const problems = parts.flatMap((n, i) => {
    const which = parts.length > 1 ? `Part ${i + 1}` : "The story";
    if (n < from * 0.9)
      return [`${which} has ${n} words and needs ${from} to ${to}. Add new events or details, not padding.`];
    if (n > to * 1.15)
      return [`${which} has ${n} words and needs ${from} to ${to}. Cut it, or split it into two parts.`];
    return [];
  });
  const opening = countWords(story.scenes[0]!.text.split(/(?<=[.!?]["']?)\s/)[0]!);
  if (opening > 18) problems.push(`The first sentence has ${opening} words. Make it under 15.`);
  const odd = story.scenes.flatMap((s, i) => (/[\d$%&*_#/<>[\]{}()]/.test(s.text) ? [i + 1] : []));
  if (odd.length)
    problems.push(`Scene ${odd.slice(0, 5).join(", ")} has digits or symbols. Write them the way they are spoken.`);
  if (parts.length > 1 && !story.recap) problems.push("The recap is missing.");
  if (story.scenes.filter((s) => s.character).length > story.scenes.length / 2)
    problems.push("Characters say more than half of the scenes. Let the narrator carry the story.");
  return problems;
}
