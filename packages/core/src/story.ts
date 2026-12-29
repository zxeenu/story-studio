import { z } from "zod";
import kokoro from "./kokoro.json" with { type: "json" };

/** Built-in animation name, or a video file inside assets/clips. */
const background = z.string().min(1);

/** "elevenlabs:<voice id>" or "kokoro:<voice name>" */
const voice = z.string().regex(/^(elevenlabs|kokoro):[\w-]+$/, 'use "elevenlabs:<voice id>" or "kokoro:<voice name>"');

export const storySchema = z.object({
  title: z.string().min(1),
  /** The narrator. */
  voice,
  /** How fast the voice speaks. Left out means its normal pace. */
  speed: z.number().min(0.7).max(1.2).optional(),
  background: background.default("starfield"),
  /** File inside assets/music. */
  music: z.string().optional(),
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
        text: z.string().trim().regex(/[\p{L}\p{N}]/u, "needs at least one spoken word"),
        /** Who says it, when that isn't the narrator. */
        voice: voice.optional(),
        background: background.optional(),
        emphasis: z.array(z.string()).default([]),
        breakAfter: z.boolean().default(false),
      }),
    )
    .min(1),
});

export type Story = z.infer<typeof storySchema>;

/**
 * How new stories sound and look: a calm narrator, no music, and one long flight through a nebula.
 * The narrator is ElevenLabs' stock voice Adam, or without a key a free one with the same pace.
 */
export const houseStyle = (elevenlabs: boolean) => ({
  ...(elevenlabs ? { voice: "elevenlabs:pNInz6obpgDQGcFmaJgB", speed: 1 } : { voice: "kokoro:am_silas", speed: 1 }),
  background: "nebula.mp4",
});
/** Clips that come with the studio, and how the story prompt describes them. */
export const BUILT_IN_CLIPS: Record<string, string> = {
  "nebula.mp4": "one long flight through a glowing nebula. The usual choice for a whole story",
  "nebula-flight.mp4": "the same flight, with a horned astronaut in front. Good for a story about one lone traveller",
};
/** Music the story prompt can describe, for those who have it. */
export const KNOWN_MUSIC: Record<string, string> = {
  "cosmic-navigation.ogg": "a deep, slow space pad with no beat. The usual choice",
  "contemplation.ogg": "soft, open ambience with no real melody, for gentle or thoughtful stories",
};

/** Kokoro's ready-made voices rush at their normal pace. The studio's own blends and ElevenLabs don't. */
function lineSpeed(voice: string) {
  const found: { mix?: object; lineSpeed?: number } | undefined = kokoro.find((k) => `kokoro:${k.id}` === voice);
  return found && !found.mix ? (found.lineSpeed ?? 0.75) : undefined;
}

/** Something one voice says in one go. */
export type Line = { text: string; voice: string; speed?: number; scenes: string[] };

/** Everything to be spoken: the story, cut wherever the voice changes, and the narrator's recap. */
export function spokenLines(story: Pick<Story, "scenes" | "recap" | "voice" | "speed">): { story: Line[]; recap: Line | null } {
  const say = (text: string, voice: string): Line => ({
    text,
    scenes: [text],
    voice,
    // The story's speed is set for its narrator. Others get the pace that suits them.
    speed: voice === story.voice ? story.speed : lineSpeed(voice),
  });
  const lines: Line[] = [];
  for (const s of story.scenes) {
    const voice = s.voice ?? story.voice;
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
    for (const part of text.split(/(?<=[.!?…]['"”’]?)\s+/).flatMap((s) => (s.length > PIECE.max ? s.match(new RegExp(`.{1,${PIECE.max}}(?=\\s|$)|\\S+`, "gsu"))! : s))) {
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
export const isPaid = (voice: string) => voice.startsWith("elevenlabs:");

/** A story written as JSON in the studio. Unknown fields are refused, so a typo can't vanish unnoticed. */
export const storyJsonSchema = z.strictObject({ ...storySchema.shape, scenes: z.array(storySchema.shape.scenes.element.strict()).min(1) });

/** A story in stories/*.json. The slug is its permanent name, so ingesting again finds the same story. */
export const storyFileSchema = z.strictObject({
  slug: z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase letters, numbers and single dashes, such as last-lighthouse"),
  ...storySchema.shape,
});
