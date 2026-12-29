import { z } from "zod";

/** Built-in animation name, or a video file inside assets/clips. */
const background = z.string().min(1);

export const storySchema = z.object({
  title: z.string().min(1),
  /** "elevenlabs:<voice id>" or "kokoro:<voice name>" */
  voice: z.string().regex(/^(elevenlabs|kokoro):[\w-]+$/, 'use "elevenlabs:<voice id>" or "kokoro:<voice name>"'),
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
 * The narrator is ElevenLabs' stock voice Adam, or a free one slowed to the same pace without a key.
 */
export const houseStyle = (elevenlabs: boolean) => ({
  ...(elevenlabs ? { voice: "elevenlabs:pNInz6obpgDQGcFmaJgB", speed: 1 } : { voice: "kokoro:am_michael", speed: 0.85 }),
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

/** What the narrator reads: the whole story, then the recap if there is one. */
export const spokenTexts = (s: Pick<Story, "scenes" | "recap">) => [s.scenes.map((x) => x.text.trim()).join(" "), ...(s.recap ? [s.recap] : [])];

/** A story written as JSON in the studio. Unknown fields are refused, so a typo can't vanish unnoticed. */
export const storyJsonSchema = z.strictObject({ ...storySchema.shape, scenes: z.array(storySchema.shape.scenes.element.strict()).min(1) });

/** A story in stories/*.json. The slug is its permanent name, so ingesting again finds the same story. */
export const storyFileSchema = z.strictObject({
  slug: z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "use lowercase letters, numbers and single dashes, such as last-lighthouse"),
  ...storySchema.shape,
});
