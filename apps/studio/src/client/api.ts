import type { Voiceover } from "@vd/core/speech";
import { notifications } from "@mantine/notifications";
import type { AiId, AiMaker, Line, ChannelId, Story, Voice } from "@vd/core";
import type { PostChange, Settings, SettingsChange, StoryVersion } from "@vd/db";
import type { Backup } from "@vd/db/backups";
import type { Exported } from "@vd/db/export";
import type { Ingested } from "@vd/db/ingest";
import type { RunStatus, TikTokAccount, WriterState } from "@vd/pipeline";
import type { Voiced } from "@vd/video";
import type { Access } from "../auth";
import type { Draft } from "../drafts";
import type { SagaStatus } from "../sagas";
import type { Pictures } from "../pictures";
import type { RequestStatus } from "../requests";
import { useCallback, useEffect, useRef, useState } from "react";

export type Asset = { name: string; url: string; size: number; duration: number; credit: string; usedBy: string[] };
export type Assets = {
  clips: Asset[];
  music: Asset[];
  sfx: Asset[];
  /** The image model is installed. */
  pictures: boolean;
};
export type SavedVoiceover = Voiceover & { url: string; usedBy: string[] };
export type Health = {
  queue: boolean;
  worker: boolean;
  speech: boolean;
  elevenlabs: boolean /** ElevenLabs credits left; null when not known. */;
  credits: number | null;
};
export type Voices = { elevenlabs: Voice[]; kokoro: Voice[]; problem: string | null };
/** A kind of story the prompt can ask for. `surprise` is the idea when none is typed. */
export type StyleInfo = { id: string; name: string; description: string; surprise: string };
export type Drafts = {
  writer: WriterState;
  /** Which AIs on the internet have a key. */
  keys: Record<AiMaker, boolean>;
  /** Why each couldn't be used the last time. */
  troubles: Partial<Record<AiMaker, string>>;
  drafts: Draft[];
};
export type VoicePreset = { name: string; voice: string; speed: number | null };
export type PresetInfo = VoicePreset & { usedBy: string[] };
export type StoryInfo = {
  slug: string;
  title: string;
  version: number;
  series: Story["series"] | null;
  scenes: number;
  changedAt: number;
  private: boolean /** Who asked for it in a chat. */;
  askedBy: string | null;
};

/** The story got a new version somewhere else, such as from an ingested file. */
export class ChangedElsewhere extends Error {}

async function call<T>(method: string, url: string, body?: unknown): Promise<T> {
  const file = body instanceof File;
  const res = await fetch(url, {
    method,
    headers: { "x-studio": "1", ...(body !== undefined && !file ? { "content-type": "application/json" } : {}) },
    body: body === undefined ? undefined : file ? body : JSON.stringify(body),
  }).catch(() => {
    throw new Error("The studio isn't running. Start it again with npm start.");
  });
  const data = await res.json().catch(() => null);
  // The page shows the login again.
  if (res.status === 401) dispatchEvent(new Event("logged-out"));
  if (res.status === 409) throw new ChangedElsewhere(data?.error);
  if (!res.ok) throw new Error(data?.error ?? `The studio answered with error ${res.status}.`);
  return data;
}

const e = encodeURIComponent;
export const api = {
  access: () => call<Access>("GET", "/api/access"),
  choosePassword: (chosen: string) => call("POST", "/api/access/new", { chosen }),
  logIn: (typed: string) => call("POST", "/api/access/in", { typed }),
  logOut: () => call("POST", "/api/access/out", {}),
  changePassword: (typed: string, chosen: string) => call("POST", "/api/access/change", { typed, chosen }),
  health: () => call<Health>("GET", "/api/health"),
  stories: () => call<StoryInfo[]>("GET", "/api/stories"),
  story: (slug: string) => call<{ story: Story; version: number }>("GET", `/api/stories/${e(slug)}`),
  createStory: (story: unknown, isPrivate = false) =>
    call<{ slug: string }>("POST", `/api/stories${isPrivate ? "?private=1" : ""}`, story),
  /** Answers with the file in stories/ that already has a private story, if any. */
  setPrivate: (slug: string, value: boolean) =>
    call<{ file: string | null }>("POST", `/api/stories/${e(slug)}/private`, { private: value }),
  saveStory: (slug: string, story: Story, version: number) =>
    call<{ version: number }>("PUT", `/api/stories/${e(slug)}`, { story, version }),
  postVersion: (slug: string, story: Story, base: number) =>
    call<{ version: number }>("POST", `/api/stories/${e(slug)}/versions`, { story, base }),
  pictures: (story: Story) => call<Pictures>("POST", "/api/pictures", { story }),
  /** Answers with the story and its pictures' descriptions, which still has to be saved. */
  describePictures: (story: Story, ai: AiId) => call<Story>("POST", "/api/pictures/describe", { story, ai }),
  drawPictures: (story: Story) => call("POST", "/api/pictures/draw", { story }),
  versions: (slug: string) => call<StoryVersion[]>("GET", `/api/stories/${e(slug)}/versions`),
  switchVersion: (slug: string, version: number) => call("POST", `/api/stories/${e(slug)}/version`, { version }),
  deleteStory: (slug: string) => call("DELETE", `/api/stories/${e(slug)}`),
  /** Starts the next episode of the series this story is in. */
  nextEpisode: (slug: string) => call<{ slug: string }>("POST", `/api/stories/${e(slug)}/episode`),
  prompt: (series: string | null, style: string) =>
    call<{ text: string; note: string }>("GET", `/api/prompt?style=${e(style)}${series ? `&series=${e(series)}` : ""}`),
  styles: () => call<StyleInfo[]>("GET", "/api/styles"),
  requests: () => call<RequestStatus>("GET", "/api/requests"),
  sagas: () => call<SagaStatus>("GET", "/api/sagas"),
  newSaga: (chatId: number, name: string, context: string) =>
    call<{ id: string }>("POST", "/api/sagas", { chatId, name, context }),
  changeSaga: (id: string, name: string, context: string) => call("POST", `/api/sagas/${e(id)}`, { name, context }),
  openSaga: (id: string) => call("POST", `/api/sagas/${e(id)}/open`),
  remixSaga: (id: string) => call("POST", `/api/sagas/${e(id)}/remix`),
  deleteSaga: (id: string) => call("DELETE", `/api/sagas/${e(id)}`),
  removeSagaPrompt: (id: string, prompt: string) => call("DELETE", `/api/sagas/${e(id)}/prompts/${e(prompt)}`),
  presets: () => call<PresetInfo[]>("GET", "/api/presets"),
  addPreset: (preset: VoicePreset) => call("POST", "/api/presets", preset),
  changePreset: (name: string, preset: VoicePreset) =>
    call<{ changed: number }>("PUT", `/api/presets/${e(name)}`, preset),
  deletePreset: (name: string) => call("DELETE", `/api/presets/${e(name)}`),
  /** Writes a draft that becomes the next version of this story, if it's kept. */
  remixStory: (slug: string, style: string, ai: AiId) => call("POST", `/api/stories/${e(slug)}/remix`, { style, ai }),
  drafts: () => call<Drafts>("GET", "/api/drafts"),
  startDrafts: (idea: string, series: string | null, style: string, count: number, ai: AiId) =>
    call("POST", "/api/drafts", { idea, series, style, count, ai }),
  keepDraft: (id: string) => call<{ slug: string }>("POST", `/api/drafts/${e(id)}/keep`),
  dropDraft: (id: string) => call("DELETE", `/api/drafts/${e(id)}`),
  ingest: (texts: { name: string; text: string }[], into?: string) =>
    call<Ingested[]>("POST", "/api/ingest", { texts, into }),
  exportAll: () => call<Exported[]>("POST", "/api/export"),
  storyFile: (slug: string) => `/api/stories/${e(slug)}/file`,
  backups: () => call<{ folder: string; backups: Backup[]; problem: string | null }>("GET", "/api/backups"),
  backUp: () => call("POST", "/api/backups"),
  restore: (name: string) => call("POST", `/api/backups/${e(name)}/restore`),
  voices: () => call<Voices>("GET", "/api/voices"),
  sceneSpeech: (line: Line, scene: number, make: boolean) =>
    call<{ clips: { src: string; start: number; end: number }[] | null; letters: number }>(
      "POST",
      "/api/speech/scene",
      { line, scene, make },
    ),
  speech: (lines: Line[], make: boolean) =>
    call<{ speech: Voiced[][] | null; letters: number }>("POST", "/api/speech", { lines, make }),
  voiceovers: () => call<SavedVoiceover[]>("GET", "/api/voiceovers"),
  deleteVoiceover: (id: string) => call("DELETE", `/api/voiceovers/${e(id)}`),
  runs: () => call<RunStatus[]>("GET", "/api/runs"),
  /** `again` makes another video of a version that already has one. */
  makeVideo: (slug: string, options: object, again: boolean) =>
    call<{ runId: string }>("POST", "/api/runs", { slug, options, again }),
  retry: (id: string) => call<string[]>("POST", `/api/runs/${e(id)}/retry`),
  remake: (id: string, background: string) =>
    call<{ runId: string }>("POST", `/api/runs/${e(id)}/remake`, { background }),
  approve: (id: string, approved: boolean) =>
    call<{ problem: string | null }>("POST", `/api/runs/${e(id)}/approve`, { approved }),
  sendDraft: (id: string, number: number, again: boolean) =>
    call<{ sent: boolean }>("POST", `/api/runs/${e(id)}/parts/${number}/draft`, { again }),
  tiktok: () => call<TikTokAccount>("GET", "/api/tiktok"),
  connectTikTok: () => call<{ url: string }>("POST", "/api/tiktok/connect", { port: Number(location.port || 80) }),
  disconnectTikTok: () => call("DELETE", "/api/tiktok"),
  saveCover: (id: string, number: number, at: number) =>
    call("POST", `/api/runs/${e(id)}/parts/${number}/cover`, { at }),
  savePost: (id: string, number: number, channel: ChannelId, change: PostChange) =>
    call("POST", `/api/runs/${e(id)}/parts/${number}/posts/${channel}`, change),
  cover: (id: string, number: number, at: number) => `/api/runs/${e(id)}/parts/${number}/cover.jpg?at=${at}`,
  settings: () => call<Settings>("GET", "/api/settings"),
  saveSettings: (change: SettingsChange) => call<Settings>("PUT", "/api/settings", change),
  removeRun: (id: string) => call("DELETE", `/api/runs/${e(id)}`),
  assets: () => call<Assets>("GET", "/api/assets"),
  upload: (kind: string, file: File) => call("PUT", `/api/assets/${kind}/${e(file.name)}`, file),
  credit: (kind: string, name: string, credit: string) =>
    call("POST", `/api/assets/${kind}/${e(name)}/credit`, { credit }),
  deleteAsset: (kind: string, name: string) => call("DELETE", `/api/assets/${kind}/${e(name)}`),
};

export const showError = (title: string) => (error: Error) =>
  void notifications.show({ color: "red", title, message: error.message, autoClose: 9000 });

/** What each page showed last, so going back to it doesn't start from an empty page. */
const seen = new Map<unknown, unknown>();

/** Load something now, and again every `every` ms if given. */
export function useLoad<T>(load: () => Promise<T>, every?: number) {
  const [data, setData] = useState<T | null>(() => (seen.get(load) as T | undefined) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [first] = useState(() => load);
  const latest = useRef(load);
  latest.current = load;
  const reload = useCallback(
    () =>
      latest.current().then(
        (d) => {
          if (Object.values<unknown>(api).includes(first)) seen.set(first, d);
          setData(d);
          setError(null);
        },
        (err: Error) => setError(err.message),
      ),
    [first],
  );
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      await reload();
      if (every && !stopped) timer = setTimeout(tick, every);
    };
    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [every, reload]);
  return { data, error, reload };
}

export const clock = (seconds: number) =>
  `${Math.floor(Math.round(seconds) / 60)}:${String(Math.round(seconds) % 60).padStart(2, "0")}`;
