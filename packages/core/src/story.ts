import { z } from "zod";
import kokoro from "./kokoro.json" with { type: "json" };

/** Built-in animation name, a video file inside assets/clips, or "illustrated" for the scenes' own pictures. */
const background = z.string().min(1);

/** "elevenlabs:<voice id>" or "kokoro:<voice name>" */
const voice = z.string().regex(/^(elevenlabs|kokoro):[\w-]+$/, 'use "elevenlabs:<voice id>" or "kokoro:<voice name>"');

/** How the captions look. The first is the usual one. */
export const CAPTION_STYLES = ["classic", "box", "single", "clean"] as const;
export type CaptionStyle = (typeof CAPTION_STYLES)[number];

/** The voice preset that a voice came from. It says where to look when the preset changes, and `voice` is what counts. */
const preset = z.string().trim().min(1).max(40).optional();

const fields = z.object({
  title: z.string().min(1),
  /** The narrator. */
  voice,
  preset,
  /** Who else speaks, and in which voice. */
  characters: z
    .array(z.strictObject({ name: z.string().trim().min(1, "a character needs a name").max(40), voice, preset }))
    .optional(),
  /** How fast the voice speaks. Left out means its normal pace. */
  speed: z.number().min(0.7).max(1.2).optional(),
  background: background.default("starfield"),
  /** How everyone and everything that keeps coming back looks in the pictures. */
  cast: z
    .array(z.strictObject({ name: z.string().trim().min(1).max(40), look: z.string().trim().min(1).max(400) }))
    .optional(),
  /** File inside assets/music. */
  music: z.string().optional(),
  captions: z.enum(CAPTION_STYLES).optional(),
  /** Which series this is an episode of. */
  series: z
    .strictObject({
      name: z.string().trim().min(1, "the series needs a name").max(60),
      episode: z.number().int().min(1),
    })
    .optional(),
  /** Spoken at the start of every part after the first. */
  recap: z.string().trim().min(1).optional(),
  hashtags: z.array(z.string().regex(/^[\p{L}\p{N}_]+$/u, "leave out the # and spaces")).default([]),
  split: z
    .object({
      targetSeconds: z.number().positive().default(75),
      minSeconds: z.number().positive().default(60),
    })
    .refine((s) => s.minSeconds <= s.targetSeconds, "minSeconds must not exceed targetSeconds")
    .prefault({}),
  scenes: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .regex(/[\p{L}\p{N}]/u, "needs at least one spoken word"),
        /** Name of the character who says it. Left out, the narrator does. */
        character: z.string().trim().min(1).optional(),
        background: background.optional(),
        /** What its picture shows. Left out, the picture before it stays. Another `seed` draws it differently. */
        picture: z
          .strictObject({ shows: z.string().trim().min(1).max(800), seed: z.number().int().min(0).default(1) })
          .optional(),
        /** File inside assets/sfx. */
        sound: z.string().min(1).optional(),
        /** Left out, the sound plays as the scene starts. */
        soundAt: z.enum(["start", "end"]).optional(),
        emphasis: z.array(z.string()).default([]),
        breakAfter: z.boolean().default(false),
      }),
    )
    .min(1),
});

export const storyFields = fields.shape;

/** Scenes used to name a voice themselves. Each of those voices becomes a character. */
function upgrade(json: unknown): unknown {
  const story = json as {
    voice?: unknown;
    characters?: { name: string; voice: string }[];
    scenes?: Record<string, unknown>[];
  } | null;
  if (!Array.isArray(story?.scenes) || !story.scenes.some((s) => typeof s?.voice === "string")) return json;
  const characters = Array.isArray(story.characters) ? [...story.characters] : [];
  const scenes = story.scenes.map((scene) => {
    if (typeof scene?.voice !== "string") return scene;
    const { voice, ...rest } = scene;
    if (rest.character || voice === story.voice) return rest;
    let who = characters.find((c) => c.voice === voice);
    if (!who) {
      const name = kokoro.find((k) => `kokoro:${k.id}` === voice)?.name;
      who = {
        name: name && !characters.some((c) => c.name === name) ? name : `Character ${characters.length + 1}`,
        voice: voice as string,
      };
      characters.push(who);
    }
    return { ...rest, character: who.name };
  });
  return { ...story, ...(characters.length ? { characters } : {}), scenes };
}

function checkCharacters({ characters = [], scenes }: z.infer<typeof fields>, ctx: z.RefinementCtx) {
  const names = characters.map((c) => c.name);
  names.forEach((name, i) => {
    if (name.toLowerCase() === "narrator")
      ctx.addIssue({
        code: "custom",
        path: ["characters", i, "name"],
        message: "leave the narrator out of the characters; the story's own voice is the narrator",
      });
    else if (names.indexOf(name) !== i)
      ctx.addIssue({ code: "custom", path: ["characters", i, "name"], message: `two characters are called “${name}”` });
  });
  scenes.forEach((s, i) => {
    if (s.character && !names.includes(s.character))
      ctx.addIssue({
        code: "custom",
        path: ["scenes", i, "character"],
        message: `is said by “${s.character}”, who isn't one of the characters`,
      });
  });
}

export const storySchema = z.preprocess(upgrade, fields.superRefine(checkCharacters));
export type Story = z.infer<typeof storySchema>;

export const ADAM = "elevenlabs:pNInz6obpgDQGcFmaJgB";
const HEART = "kokoro:af_heart";
const HEART_SPEED = 0.95;
const BELLA = "kokoro:af_bella";
const DANIEL = "kokoro:bm_daniel";
const WREN = "kokoro:am_wren";
/** Starred in the voice picker until someone changes the stars. */
export const FAVORITES = [BELLA, ADAM, HEART, DANIEL, WREN];
/** Free voices to use in place of a paid one, best first. */
const STAND_INS = {
  man: [DANIEL, WREN, "kokoro:am_silas", "kokoro:am_barnaby", "kokoro:am_voss", "kokoro:am_michael"],
  woman: [HEART, "kokoro:bf_emma", "kokoro:af_bella", "kokoro:af_sarah"],
};

/**
 * How new stories sound and look: a clear narrator, no music, and one long flight through a nebula.
 * The narrator is ElevenLabs' stock voice Adam, or Kokoro's Heart when that can't be used. `man` is the best male voice.
 */
export const houseStyle = (elevenlabs: boolean) => ({
  ...(elevenlabs ? { voice: ADAM, speed: 1 } : { voice: HEART, speed: HEART_SPEED }),
  background: "nebula.mp4",
});
export const bestMan = (elevenlabs: boolean) => (elevenlabs ? ADAM : STAND_INS.man[0]!);

/** ElevenLabs credits that some characters of text take, going by what past readings cost. */
export const creditsFor = (letters: number) => Math.ceil(letters * 0.8);
/** `credits` is null when nobody knows how many are left; then it's worth a try. */
export const canPay = (h: { elevenlabs: boolean; credits: number | null }, letters = 0) =>
  h.elevenlabs && (h.credits === null || h.credits >= Math.max(100, creditsFor(letters)));

/** How fast the prompt's narrators really read, at the speed the prompt gives them, measured from recordings. */
const WORDS_PER_MINUTE: Record<string, number> = { [ADAM]: 160, [HEART]: 200 * HEART_SPEED, [DANIEL]: 250 };
/** Stories full of short sentences and dialogue read slower than that, because of the pauses. */
const WITH_PAUSES = 0.82;
/**
 * Words that fill 75 to 95 seconds. Every part should pass one minute, even without a recap.
 * With `maxSeconds`, as many as fit in that time even with many pauses.
 */
export function partWords(voice: string, speed?: number, maxSeconds?: number | null) {
  // Kokoro's ready-made voices hurry at normal speed. Blends and ElevenLabs don't.
  const usual = WORDS_PER_MINUTE[voice] ?? (isReadyMade(voice) ? 225 : 155) * (speed ?? 1);
  const perSecond = ((voice === HEART || voice === BELLA) && speed !== undefined ? 200 * speed : usual) / 60;
  const [from, to] = [75, 95].map((s) => Math.round((perSecond * s) / 10) * 10) as [number, number];
  if (!maxSeconds) return [from, to] as [number, number];
  const most = Math.floor((perSecond * WITH_PAUSES * maxSeconds) / 10) * 10;
  return [Math.round((most * 0.8) / 10) * 10, most] as [number, number];
}

/**
 * Which voices the AI prompt recommends, going by the credits left. ElevenLabs narrates when a usual two-part story fits,
 * only speaks as a character when less is left, and isn't used at all when nearly nothing is.
 */
export function promptVoices(h: { elevenlabs: boolean; credits: number | null }) {
  const usable = canPay(h);
  // About six characters a word, with a tenth of the credits kept back.
  const words = h.credits === null ? Infinity : Math.floor((((h.credits * 0.9) / creditsFor(600)) * 100) / 50) * 50;
  const narrates = usable && words >= 2 * partWords(ADAM)[1];
  const speaks = usable && words >= 50;
  const { voice, speed } = houseStyle(narrates);
  const man = bestMan(narrates);
  const row = (who: string, id: string, pace: number) =>
    `| ${who} | \`${id}\` | \`${pace}\` | ${partWords(id).join(" to ")} |`;
  const left = h.credits?.toLocaleString("en");
  const limit =
    words === Infinity
      ? ""
      : ` Together, everything said in \`elevenlabs:\` voices must stay under ${words.toLocaleString("en")} words, or it can't be made.`;
  return {
    voice,
    speed,
    narratorMan: man,
    /** The same narrators as in the table, for the story writer. */
    choices: [
      { voice: HEART, speed: HEART_SPEED },
      { voice: man, speed: lineSpeed(man) ?? 1 },
    ],
    narrators: [
      row(voice === HEART ? "A woman, or anyone" : "A woman", HEART, HEART_SPEED),
      row(voice === man ? "A man, or anyone" : "A man", man, lineSpeed(man) ?? 1),
    ].join("\n"),
    man: bestMan(speaks),
    secondMan: STAND_INS.man[speaks ? 0 : 1]!,
    rule: narrates
      ? `Voices that start with \`elevenlabs:\` cost credits, and \`kokoro:\` voices are free.${limit}${limit ? " For a longer story, use a free narrator." : ""}`
      : speaks
        ? `Credits are low, so the narrator must be a free \`kokoro:\` voice. Only the most important man may use \`${ADAM}\`, as a character.${limit}`
        : "Use only voices that start with `kokoro:`. No others can be used right now.",
    /** For the person copying the prompt. */
    note: narrates
      ? left
        ? `You have ${left} ElevenLabs credits, so Adam can narrate up to about ${words.toLocaleString("en")} words.`
        : "Adam from ElevenLabs can narrate. The studio can't see how many credits you have left."
      : speaks
        ? `You have ${left} ElevenLabs credits, too few for Adam to narrate a whole story. A free voice narrates, and Adam can play a character.`
        : h.elevenlabs
          ? `You have ${left} ElevenLabs credits left, so the prompt uses only free voices.`
          : "There's no ElevenLabs key, so the prompt uses only free voices.",
  };
}

/** The same story with a free voice in place of every ElevenLabs one. */
export function withFreeVoices(story: Story, isWoman: (voice: string) => boolean): Story {
  const taken = new Set([story.voice, ...(story.characters ?? []).map((c) => c.voice)]);
  const swap = (voice: string) => {
    if (!isPaid(voice)) return voice;
    const options = STAND_INS[isWoman(voice) ? "woman" : "man"];
    const free = options.find((v) => !taken.has(v)) ?? options[0]!;
    taken.add(free);
    return free;
  };
  const voice = swap(story.voice);
  return {
    ...story,
    voice,
    ...(voice === story.voice ? {} : { preset: undefined }),
    speed: voice === story.voice ? story.speed : voice === HEART ? HEART_SPEED : lineSpeed(voice),
    ...(story.characters
      ? { characters: story.characters.map((c) => (isPaid(c.voice) ? { name: c.name, voice: swap(c.voice) } : c)) }
      : {}),
  };
}

/** Clips that come with the studio, and how the story prompt describes them. */
export const BUILT_IN_CLIPS: Record<string, string> = {
  "nebula.mp4": "slow, glowing clouds of colour. Fits any story, and the usual choice for a whole one",
  "nebula-flight.mp4": "the same, with a horned astronaut in front. Only for a story about space",
};
/** What the starter sounds are like, for the story prompt. Made by scripts/sounds.mjs. */
export const KNOWN_SOUNDS: Record<string, string> = {
  "boom.wav": "a deep, heavy hit, for a crash",
  "heartbeat.wav": "three slow heartbeats, for a heart that can be heard",
  "knock.wav": "three knocks on a wooden door",
  "rumble.wav": "a low rumble, for an earthquake or something huge moving",
  "whoosh.wav": "a quick rush of air, for something flying past",
  "riser.wav": "a sound that climbs for three seconds and stops dead, just before a shock",
  "static.wav": "a burst of static, for a radio or a broken line",
  "chime.wav": "a clear, ghostly bell, for a church bell or a chime",
  "thunder.ogg": "a clap of thunder",
  "glass-breaking.ogg": "glass breaking",
  "dishes-crash.ogg": "dishes smashing",
  "door-creak.ogg": "an old door creaking open",
  "door-slam.ogg": "a door slamming",
  "explosion.ogg": "an explosion",
  "car-horn.ogg": "a car horn",
  "car-revving.ogg": "a car engine revving",
  "siren.ogg": "a police siren",
  "clock-ticking.ogg": "a clock ticking",
  "applause.ogg": "a hall applauding",
  "evil-laugh.ogg": "an evil laugh",
  "wolf-howl.ogg": "a wolf howling",
  "monster-roar.ogg": "a monster roaring",
  "cat-meow.ogg": "a cat meowing",
  "cat-purr.ogg": "a cat purring",
  "dog-bark.ogg": "a dog barking",
  "gasp.ogg": "someone gasping",
  "burp.ogg": "a burp",
  "fart.ogg": "a fart",
  "toilet-flush.ogg": "a toilet flushing",
  "boing.ogg": "a cartoon spring",
  "bell-ding.ogg": "a small bell, as on a counter, a door or a bicycle",
  "gong.ogg": "a gong",
  "splash.ogg": "a splash of water",
  "whip-crack.ogg": "the crack of a whip",
  "camera-click.ogg": "a camera taking a picture",
  "rain.ogg": "rain falling",
  "rocket.ogg": "a rocket taking off",
  "teleport.ogg": "someone appearing or vanishing by magic",
  "laser.ogg": "a ray gun",
  "sawing.ogg": "a saw going through wood",
  "heart-beating.ogg": "a heart beating",
  "phone-ringing.ogg": "an old phone ringing",
};
/** Not offered to AIs: nothing in a story makes the first, and there is a better recording of the second. */
export const BY_HAND = ["riser.wav", "heartbeat.wav"];
/** What a line has to mention for each sound, from the start of a word. */
const HEARD: Record<string, string> = {
  "boom.wav": String.raw`boom(s|ed|ing)?\b|gunshot|(a|the|loud|violent|deafening|almighty) (crash|bang|thud)\b|crash(ed|es|ing)? (into|through|down|onto|to the)|(roof|ceiling|building|house|tower|bridge|wall|floor|tunnel|shelf|shelves|stage)s?\s+(\w+\s+){0,2}(collapsed|caved in)|(slammed|crashed|fell) (to|onto|into) the (floor|ground)`,
  "heartbeat.wav": String.raw`heart\s+(?!skip)(\w+\s+){0,2}(?<!skipped a |skip a |skips a )(beat(s|ing)?\b|pound|thump|rac(ed|ing)|hammer)|(hear|heard|sound of)\s+(\w+\s+){0,3}heartbeats?|heartbeats?\s+(\w+\s+){0,2}(pound|thump|echo|in my ears)`,
  "knock.wav": String.raw`knock(s|ed|ing)?\s+(on|at|twice|three times|again|came)|(a|the|three|loud|heavy) knock(s|ing)?\b`,
  "rumble.wav": String.raw`rumbl|tremor|earthquake|avalanche|(ground|floor|walls?|building|house|earth)\s+(\w+\s+){0,2}(shak|shook|trembl)`,
  "whoosh.wav": String.raw`whoosh|swoosh|gust|(flew|flies|flying|shot|rushed|zoomed|whizzed)\s+(past|over|by|across|through)`,
  "riser.wav": "$^",
  "static.wav": String.raw`(burst|crackle|hiss|wall|roar|blast) of static|static\s+(hiss|crackl|filled|burst|roar)|radio\s+(\w+\s+){0,2}(crackl|hiss|buzz)|cut to static`,
  "chime.wav": String.raw`(church\s+)?bells?\b|chim(e|es|ed|ing)\b`,
  "thunder.ogg": "thunder|lightning",
  "glass-breaking.ogg": String.raw`shatter(ed|s|ing)?\s+(\w+\s+){0,2}(glass|window|mirror|windshield|bottle|chandelier)|(glass|window|mirror|windshield|bottle|chandelier)s?\s+(\w+\s+){0,2}(shatter|smash|broke|break|crack)|(smash|broke|break)\w*\s+(\w+\s+){0,2}(glass|window|mirror|windshield|bottle|chandelier)s?\b`,
  "dishes-crash.ogg": String.raw`(plate|dish|cup|mug|vase|bowl)\w*\s+(\w+\s+){0,2}(smash|broke|crash|shatter)|(smash|broke|dropp)\w*\s+(\w+\s+){0,2}(plate|dish|cup|mug|vase|bowl)`,
  "door-creak.ogg": "creak",
  "door-slam.ogg": String.raw`doors?\s+(\w+\s+){0,2}slam|slam\w*\s+(\w+\s+){0,2}doors?\b`,
  "explosion.ogg": String.raw`explo(ded|des|ding|sions?)\b(?! (in|with) (laughter|applause|anger|rage))|detonat|blew up|volcano\s+(\w+\s+){0,2}erupt`,
  "car-horn.ogg": String.raw`honk|(car|truck)\s+horns?`,
  "car-revving.ogg": String.raw`revv(ed|ing)|engines?\s+(\w+\s+){0,2}(roar|revv)|sped (off|away)|floored it`,
  "siren.ogg": String.raw`sirens?\b|ambulance|police cars?`,
  "clock-ticking.ogg": String.raw`(clock|watch|bomb|timer|something)\s+(\w+\s+){0,2}tick|ticking\s+(clock|watch|bomb|sound|noise)|clocks?\s+(\w+\s+)?(tick|struck)`,
  "applause.ogg": "applau|clapp(ed|ing)|standing ovation",
  "evil-laugh.ogg": String.raw`cackl|maniacal|laugh\w*\s+like\s+a\s+(maniac|villain)|(evil|wicked|sinister)\s+laugh`,
  "wolf-howl.ogg": String.raw`howl(s|ed|ing)?\b(?! with laughter)`,
  "monster-roar.ogg": String.raw`(monster|beast|creature|dragon|lion|bear|dinosaur|it|he|she)\s+(\w+\s+){0,2}roar|roar of (a|the) (monster|beast|creature|dragon|lion|bear)`,
  "cat-meow.ogg": "meow|mew(s|ed|ing)",
  "cat-purr.ogg": "purr",
  "dog-bark.ogg": String.raw`bark(s|ed|ing)\b(?! (at me|orders|out|an order))`,
  "gasp.ogg": "gasp",
  "burp.ogg": "burp|belch",
  "fart.ogg": String.raw`fart(s|ed|ing)?\b|whoopee cushion|(broke|break|breaking) wind`,
  "toilet-flush.ogg": String.raw`toilet\s+(\w+\s+){0,2}flush|flush\w*\s+(\w+\s+){0,2}(toilet|down)`,
  "boing.ogg": String.raw`boing|trampoline|bounc(ed|es|ing)\s+(up|on|around|down|across)\b`,
  "bell-ding.ogg": String.raw`doorbell|ding(ed)?\b|(bicycle|reception|service|elevator|microwave)\s+(bell|ding)`,
  "gong.ogg": String.raw`gongs?\b`,
  "splash.ogg": "splash|cannonball",
  "whip-crack.ogg": String.raw`whip\s+crack|crack\w*\s+(\w+\s+){0,2}whip|crack of (a|the|his|her) whip`,
  "camera-click.ogg": String.raw`(took|take|takes|taking|snapp?(ed|ing|s)?)\s+(a|the|my|his|her|one)\s+(\w+\s+){0,2}(photo|picture|selfie)|camera\s+(\w+\s+){0,2}(click|flash)|shutter`,
  "rain.ogg": String.raw`rain(ed|ing|drops?|storm)\b|rain\s+(\w+\s+){0,2}(fell|falling|pour|hammer|lash|drumm|beat|against|on the)|(sound|roar) of (the )?rain|pouring rain|downpour`,
  "rocket.ogg": "rocket|blast(ed|s)? off|lift-?off",
  "teleport.ogg": String.raw`teleport|(vanish|disappear)(ed|es)\s+(\w+\s+)?(into thin air|in a (flash|puff)|before my eyes)|portal\s+(\w+\s+){0,2}open`,
  "laser.ogg": String.raw`lasers?\b|ray guns?\b`,
  "sawing.ogg": String.raw`saw(ed|ing)\s+(\w+\s+){0,2}(through|off|in half)|hacksaw|handsaw|chainsaw`,
  "heart-beating.ogg": String.raw`heart\s+(?!skip)(\w+\s+){0,2}(?<!skipped a |skip a |skips a )(beat(s|ing)?\b|pound|thump|rac(ed|ing)|hammer)|(hear|heard|sound of)\s+(\w+\s+){0,3}heartbeats?|heartbeats?\s+(\w+\s+){0,2}(pound|thump|echo|in my ears)`,
  "phone-ringing.ogg": String.raw`phones?\s+(\w+\s+){0,2}(rang|ring)|ringing\s+(\w+\s+){0,2}phone|phone call`,
};
/**
 * Where a sound plays in a line that mentions what makes it, or null when the line doesn't. AIs like to put a sound on
 * whatever feels tense. Your own files go by the words in their names.
 */
export function soundIn(line: string, sound: string): "start" | "end" | null {
  const words = sound
    .replace(/\.\w+$/, "")
    .split(/[^\p{L}]+/u)
    .filter((w) => w.length > 2);
  const own = words.length ? new RegExp(`\\b(${words.join("|")})`, "iu") : null;
  const at = HEARD[sound] ? line.search(new RegExp(`\\b(${HEARD[sound]})`, "i")) : own ? line.search(own) : -1;
  return at < 0 ? null : at < line.length / 3 ? "start" : "end";
}
/** Music the story prompt can describe, for those who have it. */
export const KNOWN_MUSIC: Record<string, string> = {
  "cosmic-navigation.ogg": "deep, slow and calm, with no beat. The usual choice",
  "contemplation.ogg": "soft, open ambience with no real melody, for gentle or thoughtful stories",
};

const kokoroVoice = (voice: string): { mix?: object; lineSpeed?: number } | undefined =>
  kokoro.find((k) => `kokoro:${k.id}` === voice);
const isReadyMade = (voice: string) => !!kokoroVoice(voice) && !kokoroVoice(voice)!.mix;
/** Kokoro's ready-made voices rush a little at their normal pace, and the studio's own blends are slow. ElevenLabs is left alone. */
function lineSpeed(voice: string) {
  const found = kokoroVoice(voice);
  return found && (found.lineSpeed ?? (found.mix ? 1.15 : 0.9));
}

/** The pace that suits a voice when it narrates. */
export const narratorSpeed = (voice: string) => (voice === HEART ? HEART_SPEED : (lineSpeed(voice) ?? 1));

/** Something one voice says in one go. */
export type Line = { text: string; voice: string; speed?: number; scenes: string[] };

/** Everything to be spoken: the story, cut wherever the voice changes, and the narrator's recap. */
export function spokenLines(story: Pick<Story, "scenes" | "recap" | "voice" | "speed" | "characters">): {
  story: Line[];
  recap: Line | null;
} {
  const say = (text: string, voice: string): Line => ({
    text,
    scenes: [text],
    voice,
    // The story's speed is set for its narrator. Others get the pace that suits them.
    speed: voice === story.voice ? story.speed : lineSpeed(voice),
  });
  const lines: Line[] = [];
  for (const s of story.scenes) {
    const voice = story.characters?.find((c) => c.name === s.character)?.voice ?? story.voice;
    const last = lines.at(-1);
    if (last?.voice === voice) {
      last.text += ` ${s.text.trim()}`;
      last.scenes.push(s.text.trim());
    } else lines.push(say(s.text.trim(), voice));
  }
  return { story: lines, recap: story.recap ? say(story.recap, story.voice) : null };
}
const PIECE = { min: 250, max: 800 };
/**
 * Cuts a line into pieces that are spoken and saved one by one, so an edit only costs the piece it is in.
 * Where to cut depends on the scenes nearby and not on what came before, so the other pieces stay the same.
 */
export function cutPieces(scenes: string[]): string[] {
  const short = scenes.flatMap((text) => {
    if (text.length <= PIECE.max) return [text];
    // One huge scene: cut at its sentences, or between words when a sentence is huge too.
    const out: string[] = [];
    for (const part of text
      .split(/(?<=[.!?…]['"”’]?)\s+/)
      .flatMap((s) => (s.length > PIECE.max ? s.match(new RegExp(`.{1,${PIECE.max}}(?=\\s|$)|\\S+`, "gsu"))! : s))) {
      const joined = `${out.at(-1) ?? ""} ${part.trim()}`.trim();
      if (out.length && joined.length <= PIECE.max) out[out.length - 1] = joined;
      else out.push(part.trim());
    }
    return out;
  });
  const marks = (s: string) => [...s].reduce((h, c) => Math.imul(h ^ c.codePointAt(0)!, 16777619), 2166136261) >>> 0;
  const pieces: string[] = [];
  let open = false;
  for (const text of short) {
    const last = pieces.at(-1);
    if (open && last!.length + text.length < PIECE.max) pieces[pieces.length - 1] = `${last} ${text}`;
    else pieces.push(text);
    open = pieces.at(-1)!.length < PIECE.min || (marks(text) >>> 8) % 3 !== 0;
  }
  // A voice needs a few words to get going.
  const end = pieces.at(-1)!;
  if (pieces.length > 1 && end.length < 120) pieces.splice(-2, 2, `${pieces.at(-2)} ${end}`);
  return pieces;
}
/** The spoken line a scene is part of, and which of the line's scenes it is. Scenes without words are left out. */
export function sceneLine(story: Story, index: number): { line: Line; scene: number } | null {
  const spoken = (s: Story["scenes"][number]) => /[\p{L}\p{N}]/u.test(s.text);
  if (!story.scenes[index] || !spoken(story.scenes[index])) return null;
  let scene = story.scenes.slice(0, index).filter(spoken).length;
  for (const line of spokenLines({ ...story, scenes: story.scenes.filter(spoken) }).story) {
    if (scene < line.scenes.length) return { line, scene };
    scene -= line.scenes.length;
  }
  return null;
}
export const isPaid = (voice: string) => voice.startsWith("elevenlabs:");

/** A story written as JSON in the studio. Unknown fields are refused, so a typo can't vanish unnoticed. */
export const storyJsonSchema = z.preprocess(
  upgrade,
  z
    .strictObject({ ...storyFields, scenes: z.array(storyFields.scenes.element.strict()).min(1) })
    .superRefine(checkCharacters),
);

/** A story in stories/*.json. The slug is its permanent name, so ingesting again finds the same story. */
export const storyFileSchema = z.preprocess(
  upgrade,
  z
    .strictObject({
      slug: z
        .string()
        .max(80)
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase letters, numbers and single dashes, such as last-lighthouse"),
      ...storyFields,
    })
    .superRefine(checkCharacters),
);

/** What a new story says until someone writes it. */
export const FIRST_LINE = "Write your opening line here.";

/** A new story that carries on a series: the same cast and look as `last`, and nothing written yet. */
export function nextEpisode(last: Story, episode: number): Story {
  const { voice, preset, speed, characters, background, cast, music, captions, hashtags, split } = last;
  return storySchema.parse({
    title: "Untitled episode",
    voice,
    preset,
    speed,
    characters,
    background,
    cast,
    music,
    captions,
    hashtags,
    split,
    series: { name: last.series?.name ?? last.title.slice(0, 60), episode },
    scenes: [{ text: FIRST_LINE }],
  });
}

/** Tells the AI prompt about a series, so its next episode fits. `episodes` are oldest first. */
export function seriesPrompt(episodes: Story[]): string {
  const last = episodes.at(-1)!;
  const { name } = last.series!;
  const episode = Math.max(...episodes.map((e) => e.series!.episode)) + 1;
  const [from, to] = partWords(last.voice, last.speed);
  const line = (s: Story["scenes"][number]) => (s.character ? `${s.character}: "${s.text}"` : s.text);
  return `
## The series

This is episode ${episode} of "${name}". People may see it first, so it has to work alone, but it takes place in the same world and nothing in it contradicts the earlier episodes. Bring the people back, and move something in their lives forward.

These settings are fixed for the whole series. Copy them exactly. Where another part of this page says otherwise, these win:

- \`"series": ${JSON.stringify({ name, episode })}\`
- \`"voice": ${JSON.stringify(last.voice)}\`${last.speed === undefined ? ", and leave `speed` out" : ` and \`"speed": ${last.speed}\``}, with ${from} to ${to} words in each part
- \`"background": ${JSON.stringify(last.background)}\`${last.music ? ` and \`"music": ${JSON.stringify(last.music)}\`` : ""}
${last.characters?.length ? `- Returning characters keep their names and voices: \`${JSON.stringify(last.characters)}\`. List only those who speak in this episode. You may add new ones, with voices nobody has yet.\n` : ""}
${
  episodes.length > 1
    ? `Earlier episodes:\n\n${episodes
        .slice(0, -1)
        .map((e) => `- Episode ${e.series!.episode}, "${e.title}". ${e.recap ?? e.scenes[0]!.text}`)
        .join("\n")}\n\n`
    : ""
}The latest one, episode ${last.series!.episode}, "${last.title}", in full:

> ${last.scenes.map(line).join(" ")}
`;
}
