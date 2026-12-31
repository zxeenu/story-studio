import { Alert, Button, Group, Loader, SegmentedControl, Stack, Switch, Text } from "@mantine/core";
import { Player, type PlayerRef } from "@remotion/player";
import { canPay, creditsFor, estimateSpeech, isPaid, spokenLines, type Story } from "@vd/core";
import { buildTimeline, FPS, HEIGHT, WIDTH, type PartProps, type Voiced } from "@vd/video";
import { StoryPart } from "@vd/video/player";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, clock, type Assets, type Health } from "./api";

export const storyText = (story: Story) => story.scenes.map((s) => s.text.trim()).join(" ");
const linesOf = (story: Story) => {
  const { story: lines, recap } = spokenLines(story);
  return recap ? [...lines, recap] : lines;
};

/** The parts as they will be rendered, timed by real speech when it exists. */
export function useTimeline(
  story: Story | null,
  assets: Assets | null,
  safeZones: boolean,
  pictures: (string | null)[],
) {
  const [voiced, setVoiced] = useState<{ key: string; speech: Voiced[][] | null; letters: number } | null>(null);
  const key = story ? JSON.stringify(linesOf(story)) : "";
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` holds everything in the story that is spoken
  useEffect(() => {
    if (!story) return;
    let stale = false;
    const timer = setTimeout(() => {
      api.speech(linesOf(story), false).then(
        (r) => {
          if (!stale) setVoiced({ key, ...r });
        },
        () => {},
      );
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key]);

  const speech = voiced?.key === key ? voiced.speech : null;
  const result = useMemo((): { parts: PartProps[]; error: string | null } => {
    if (!story) return { parts: [], error: null };
    try {
      const all: Voiced[][] = speech ?? linesOf(story).map((l) => [{ src: null, ...estimateSpeech(l.text) }]);
      const count = spokenLines(story).story.length;
      const clip = (name: string) => {
        const found = assets?.clips.find((c) => c.name === name);
        return found ? `${found.url}#${found.duration}` : name;
      };
      const known = new Set(assets?.clips.map((c) => c.name));
      const parts = buildTimeline({
        story,
        speech: all.slice(0, count),
        recap: all[count] ?? null,
        sound: (name) => {
          const found = assets?.sfx.find((x) => x.name === name);
          return found ? { src: found.url, duration: found.duration } : null;
        },
        picture: (scene) => pictures[scene] ?? null,
        music: assets?.music.find((m) => m.name === story.music)?.url ?? null,
        background: (name) =>
          known.has(name) ? clip(name) : ["starfield", "ice", "signal", "warp"].includes(name) ? name : "starfield",
        showSafeZones: safeZones,
      });
      return { parts, error: null };
    } catch (e) {
      return { parts: [], error: (e as Error).message };
    }
  }, [story, speech, assets, safeZones, pictures]);
  return {
    ...result,
    key,
    checked: voiced?.key === key,
    voiced: !!speech,
    letters: voiced?.key === key ? voiced.letters : 0,
    setSpeech: (r: { speech: Voiced[][] | null; letters: number }) => setVoiced({ key, ...r }),
    check: () =>
      story &&
      api.speech(linesOf(story), false).then(
        (r) => setVoiced({ key, ...r }),
        () => {},
      ),
  };
}

type Props = {
  story: Story;
  /** Pause, because something else is playing. */
  quiet: boolean;
  health: Health | null;
  /** Swap every ElevenLabs voice for a free one. */
  onFreeVoices: () => void;
  timeline: ReturnType<typeof useTimeline>;
  /** Jump to this moment; a new object jumps again. */
  seek: { part: number; time: number } | null;
  safeZones: boolean;
  onSafeZones: (on: boolean) => void;
};

export function Preview({ story, quiet, health, onFreeVoices, timeline, seek, safeZones, onSafeZones }: Props) {
  const { parts, error, voiced, checked, key } = timeline;
  const [part, setPart] = useState(1);
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const player = useRef<PlayerRef>(null);
  const current = parts[Math.min(part, parts.length) - 1];

  useEffect(() => {
    if (quiet) player.current?.pause();
  }, [quiet]);
  useEffect(() => {
    if (seek) setPart(seek.part);
  }, [seek]);
  useEffect(() => {
    if (seek && current?.part === seek.part) player.current?.seekTo(Math.round(seek.time * FPS) + 6);
  }, [seek, current?.part]);

  const cost = timeline.letters;
  const paid = linesOf(story).some((l) => isPaid(l.voice));
  const letters = linesOf(story).reduce((n, l) => n + l.text.length, 0);
  const speak = async () => {
    setMaking(true);
    setFailed(null);
    await api.speech(linesOf(story), true).then(timeline.setSpeech, (e: Error) => {
      setFailed({ key, message: e.message });
      // Some of it may have been made.
      void timeline.check();
    });
    setMaking(false);
  };
  const problem = failed?.key === key ? failed.message : null;
  const short = !!cost && !!health && !canPay(health, cost);
  // Voices made on this computer are free, so they come by themselves once typing stops.
  const byItself = !paid && !problem && story.scenes.every((x) => x.text.trim());
  const latest = useRef(speak);
  latest.current = speak;
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` starts the wait again after every change to the text
  useEffect(() => {
    if (!byItself || !checked || voiced || making) return;
    const timer = setTimeout(() => void latest.current(), 2000);
    return () => clearTimeout(timer);
  }, [key, byItself, checked, voiced, making]);
  return (
    <Stack className="preview" gap="sm">
      {parts.length > 1 ? (
        <SegmentedControl
          fullWidth
          value={String(current!.part)}
          onChange={(v) => setPart(Number(v))}
          data={parts.map((p) => ({ value: String(p.part), label: `Part ${p.part}, ${clock(p.duration)}` }))}
        />
      ) : null}
      <div className="phone">
        {current ? (
          <Player
            key={current.part}
            ref={player}
            component={StoryPart}
            inputProps={current}
            durationInFrames={Math.ceil(current.duration * FPS)}
            compositionWidth={WIDTH}
            compositionHeight={HEIGHT}
            fps={FPS}
            controls
            // Voices, music and sounds can overlap.
            numberOfSharedAudioTags={12}
            acknowledgeRemotionLicense
            style={{ width: "100%", height: "100%" }}
          />
        ) : null}
      </div>
      {error ? <Alert color="red">{error}</Alert> : null}
      {voiced || !checked ? null : byItself ? (
        <Group gap="xs" role="status">
          <Loader size="xs" />
          <Text size="sm">
            Making the voice{letters > 3000 ? ", which can take a few minutes for a story this long" : ""}. The preview
            is silent until it's ready.
          </Text>
        </Group>
      ) : short ? (
        <Alert color="yellow" title={health.elevenlabs ? "Not enough ElevenLabs credits" : "No ElevenLabs key"}>
          <Text size="sm" mb="sm">
            {health.elevenlabs
              ? `This voice needs about ${creditsFor(cost).toLocaleString()} credits and you have ${health.credits?.toLocaleString()} left.`
              : "This story uses an ElevenLabs voice, which needs a key in the .env file."}{" "}
            Free voices can stand in, and you can switch back later.
          </Text>
          <Button size="xs" onClick={onFreeVoices}>
            Use free voices
          </Button>
        </Alert>
      ) : (
        <>
          {problem ? (
            <Alert color="red" title="Couldn't make the voice">
              {problem}
            </Alert>
          ) : null}
          <Button onClick={speak} loading={making}>
            {problem ? "Try again" : "Add the voice"}
          </Button>
          <Text size="sm">
            The preview is silent until the voice is made.
            {cost
              ? ` It uses about ${creditsFor(cost).toLocaleString()} ElevenLabs credits${health?.credits != null ? ` of your ${health.credits.toLocaleString()}` : ""}. Anything you already have is used again.`
              : ""}
          </Text>
        </>
      )}
      <Switch
        label="Show what TikTok covers"
        checked={safeZones}
        onChange={(e) => onSafeZones(e.currentTarget.checked)}
      />
    </Stack>
  );
}
