/** The settings for Telegram requests, as the admin changes them with `.story-set` in a chat. */
import { AIS, type AiId, ILLUSTRATED, MAX_PARTS, type TelegramSettings, telegramSettingsSchema } from "@vd/core";

/** What can be chosen here, by the names people type. */
export type Choices = {
  kinds: { id: string; name: string }[];
  /** Clips and moving looks that are there now. */
  backgrounds: string[];
  /** Free voices. */
  narrators: { id: string; name: string }[];
  /** Which writers can be used now. */
  canUse: (ai: AiId) => boolean;
};
export type Answer = { settings: TelegramSettings | null; ok: boolean; text: string };

const WRITERS: Record<string, AiId> = {
  local: "local",
  gemini: "gemini-helium",
  opus: "claude-opus-5-6",
  sonnet: "claude-sonnet-5-6",
  haiku: "claude-haiku-5-5",
};
/** For what is left to the story writer. */
const ANY = "any";
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
const plain = (name: string) => name.toLowerCase().replace(/\.(mp4|webm|mov)$/, "");
const onOff = (value: string) => (value === "on" ? true : value === "off" ? false : undefined);

type Setting = {
  now: (t: TelegramSettings, c: Choices) => string;
  /** What may follow the name. */
  takes: (c: Choices) => string;
  /** Undefined when it can't be that. */
  read: (value: string, c: Choices) => Partial<TelegramSettings> | undefined;
};
const whole = (value: string, from: number, to: number) => {
  const n = /^\d{1,5}$/.test(value) ? Number(value) : Number.NaN;
  return n >= from && n <= to ? n : undefined;
};
const some = <K extends keyof TelegramSettings>(key: K, value: TelegramSettings[K] | undefined) =>
  value === undefined ? undefined : ({ [key]: value } as Partial<TelegramSettings>);

const SETTINGS: Record<string, Setting> = {
  parts: {
    now: (t) => String(t.maxParts),
    takes: () => `1 to ${MAX_PARTS}`,
    read: (v) => some("maxParts", whole(v, 1, MAX_PARTS)),
  },
  length: {
    now: (t) => (t.maxSeconds === null ? "usual" : clock(t.maxSeconds)),
    takes: () => "0:30 to 5:00, or usual",
    read: (v) => {
      if (v === "usual") return { maxSeconds: null };
      const [, minutes, seconds] = /^(\d):([0-5]\d)$/.exec(v) ?? [];
      const total = Number(minutes) * 60 + Number(seconds);
      return total >= 30 && total <= 300 ? { maxSeconds: total } : undefined;
    },
  },
  cut: { now: (t) => (t.cut ? "on" : "off"), takes: () => "on or off", read: (v) => some("cut", onOff(v)) },
  letters: {
    now: (t) => (t.maxLetters === null ? "all" : String(t.maxLetters)),
    takes: () => "50 to 4000, or all",
    read: (v) => (v === "all" ? { maxLetters: null } : some("maxLetters", whole(v, 50, 4000))),
  },
  hours: {
    now: (t) => String(t.maxHours),
    takes: () => "1 to 12",
    read: (v) => some("maxHours", whole(v, 1, 12)),
  },
  writer: {
    now: (t) => Object.keys(WRITERS).find((name) => WRITERS[name] === t.ai) ?? t.ai,
    takes: (c) =>
      Object.keys(WRITERS)
        .filter((name) => c.canUse(WRITERS[name]!))
        .join(", "),
    read: (v, c) => {
      const ai = Object.hasOwn(WRITERS, v) ? WRITERS[v] : undefined;
      return ai && c.canUse(ai) ? { ai } : undefined;
    },
  },
  kind: {
    now: (t) => t.style,
    takes: (c) => c.kinds.map((k) => k.id).join(", "),
    read: (v, c) => some("style", c.kinds.find((k) => k.id.toLowerCase() === v || k.name.toLowerCase() === v)?.id),
  },
  background: {
    now: (t) => (t.background === null ? ANY : plain(t.background)),
    takes: (c) => [ANY, ...c.backgrounds.map(plain)].join(", "),
    read: (v, c) =>
      v === ANY
        ? { background: null }
        : some(
            "background",
            c.backgrounds.find((b) => plain(b) === plain(v)),
          ),
  },
  saga: {
    now: (t) => (t.sagas ? "on" : "off"),
    takes: () => "on or off",
    read: (v) => some("sagas", onOff(v)),
  },
  chaos: {
    now: (t) => (t.chaos ? "on" : "off"),
    takes: () => "on or off",
    read: (v) => some("chaos", onOff(v)),
  },
  narrator: {
    now: (t, c) =>
      t.narrator === null ? ANY : (c.narrators.find((n) => n.id === t.narrator)?.name.toLowerCase() ?? t.narrator),
    takes: (c) => [ANY, ...c.narrators.map((n) => n.name.toLowerCase()).sort()].join(", "),
    read: (v, c) =>
      v === ANY ? { narrator: null } : some("narrator", c.narrators.find((n) => n.name.toLowerCase() === v)?.id),
  },
};

const HOW = [
  "To see what one can be: .story-set kind",
  "To change it: .story-set kind bean",
  "To stop and start: .story-set pause, .story-set resume",
  "For the stories this chat tells together: .story-set saga",
].join("\n");
const overview = (t: TelegramSettings, c: Choices) =>
  [
    `Story requests are ${t.paused ? "paused" : "on"}.`,
    ...Object.entries(SETTINGS).map(([name, s]) => `${name}: ${s.now(t, c)}`),
    "",
    HOW,
  ].join("\n");

/** Answers what the admin typed after `.story-set`. Without `settings`, nothing has to be saved. */
export function changeSettings(typed: string, now: TelegramSettings, choices: Choices): Answer {
  const [name = "", ...rest] = typed.trim().toLowerCase().split(/\s+/);
  const value = rest.join(" ");
  // It sounds like a kind, but it is a setting of its own.
  if (name === "kind" && value === "chaos") return changeSettings("chaos on", now, choices);
  const no = (text: string): Answer => ({ settings: null, ok: false, text });
  if (!name) return { settings: null, ok: true, text: overview(now, choices) };
  if ((name === "pause" || name === "resume") && !value) {
    const paused = name === "pause";
    return {
      settings: { ...now, paused },
      ok: true,
      text: paused
        ? "Paused. New requests wait until .story-set resume, or until they are too old."
        : "Taking requests again.",
    };
  }
  const setting = Object.hasOwn(SETTINGS, name) ? SETTINGS[name] : undefined;
  if (!setting)
    return no(`There is no setting with that name. There are: ${Object.keys(SETTINGS).join(", ")}, pause, resume.`);
  if (!value)
    return {
      settings: null,
      ok: true,
      text: `${name}: ${setting.now(now, choices)}\nIt can be: ${setting.takes(choices)}.`,
    };
  const change = setting.read(value, choices);
  const next = change && telegramSettingsSchema.safeParse({ ...now, ...change });
  if (!next?.success) return no(`${name} can't be that. It can be: ${setting.takes(choices)}.`);
  if (name === "chaos" && next.data.chaos !== now.chaos)
    return {
      settings: next.data,
      ok: true,
      text: next.data.chaos
        ? "chaos is on. Every request now gets a random kind, background, speed and sounds. Your other settings had a good run."
        : "chaos is off, if you're sure. Stories will make sense again, and everyone will know who did this. To undo your mistake: .story-set chaos on",
    };
  const paid = name === "writer" && AIS[next.data.ai].maker === "claude" ? " Every story now costs money." : "";
  const shared =
    name === "writer" && AIS[next.data.ai].maker === "gemini" ? " Google may use and read what people ask for." : "";
  return {
    settings: next.data,
    ok: true,
    text: `${name} was ${setting.now(now, choices)}, and is now ${setting.now(next.data, choices)}.${paid}${shared}`,
  };
}

/** Illustrated only counts when pictures can be drawn here. */
export const backgroundsFor = (clips: string[], looks: readonly string[], pictures: boolean) => [
  ...(pictures ? [ILLUSTRATED] : []),
  ...looks,
  ...clips,
];
