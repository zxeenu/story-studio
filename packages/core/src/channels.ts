import { z } from "zod";

type Channel = {
  name: string;
  /** Set when the post has a title of its own. */
  titleLimit?: number;
  captionLimit: number;
  maxHashtags?: number;
  maxSeconds?: number;
  /** What to do about AI labels when posting by hand. */
  aiNote: string;
  linkExample: string;
  /** The studio can send videos to its drafts. */
  drafts?: boolean;
};

/**
 * Everywhere videos can be posted. To add a channel, add it here; the Settings page and the
 * post kit pick it up. Platforms change their limits, so the kit only warns about them.
 */
export const CHANNELS = {
  tiktok: {
    name: "TikTok",
    captionLimit: 2200,
    linkExample: "https://www.tiktok.com/…",
    drafts: true,
    aiNote: "Turn on TikTok's AI-generated content setting, because the voice is AI.",
  },
  youtube: {
    name: "YouTube Shorts",
    titleLimit: 100,
    captionLimit: 5000,
    maxSeconds: 180,
    linkExample: "https://www.youtube.com/shorts/…",
    aiNote: "YouTube asks about altered or synthetic content. Say yes if anything could pass for real.",
  },
  instagram: {
    name: "Instagram Reels",
    captionLimit: 2200,
    maxHashtags: 5,
    linkExample: "https://www.instagram.com/reel/…",
    aiNote: "Look for the AI label option when you post, because the voice is AI.",
  },
  facebook: {
    name: "Facebook Reels",
    captionLimit: 2200,
    linkExample: "https://www.facebook.com/reel/…",
    aiNote: "Look for the AI label option when you post, because the voice is AI.",
  },
} satisfies Record<string, Channel>;

export type ChannelId = keyof typeof CHANNELS;
export const CHANNEL_IDS = Object.keys(CHANNELS) as ChannelId[];
export const channelOf = (id: ChannelId): Channel => CHANNELS[id];

/** What the Settings page controls for each channel. */
export const channelConfigSchema = z.strictObject({
  enabled: z.boolean(),
  /** Added to every caption on this channel. */
  hashtags: z.array(z.string().regex(/^[\p{L}\p{N}_]+$/u, "can only have letters, numbers and _")).max(10),
  /** Send approved videos to the channel's drafts without asking again. */
  autoSend: z.boolean().default(false),
});
export type ChannelConfig = z.infer<typeof channelConfigSchema>;

const tagsIn = (text: string) => text.match(/#[^\s#]+/g) ?? [];

/** The usual caption for a channel: the video's own, with the channel's hashtags after the others. */
export function channelCaption(description: string, hashtags: string[]) {
  const there = new Set(tagsIn(description).map((t) => t.toLowerCase()));
  const extra = hashtags.map((t) => `#${t}`).filter((t) => !there.has(t.toLowerCase()));
  if (!extra.length) return description;
  const lines = description.split("\n");
  const at = lines.findIndex((l) => /^#\S+(\s+#\S+)*$/.test(l.trim()));
  if (at < 0) return `${description}\n\n${extra.join(" ")}`;
  lines[at] = `${lines[at]!.trim()} ${extra.join(" ")}`;
  return lines.join("\n");
}

/** What the platform may not accept. */
export function channelWarnings(
  id: ChannelId,
  { title, caption, duration }: { title: string; caption: string; duration: number },
): string[] {
  const c = channelOf(id);
  const tags = tagsIn(caption).length;
  return [
    ...(c.titleLimit && title.length > c.titleLimit
      ? [`The title has ${title.length} characters. ${c.name} allows ${c.titleLimit}.`]
      : []),
    ...(caption.length > c.captionLimit
      ? [`The caption has ${caption.length} characters. ${c.name} allows about ${c.captionLimit}.`]
      : []),
    ...(c.maxHashtags && tags > c.maxHashtags
      ? [`There are ${tags} hashtags. ${c.name} allows ${c.maxHashtags}.`]
      : []),
    ...(c.maxSeconds && duration > c.maxSeconds
      ? [`This part is longer than the ${c.maxSeconds / 60} minutes ${c.name} allows.`]
      : []),
  ];
}
