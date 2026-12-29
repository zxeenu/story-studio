import { Alert, Button, Group, Loader, SegmentedControl, Stack, Switch, Text } from "@mantine/core";
import { Player, type PlayerRef } from "@remotion/player";
import { estimateSpeech, type Story } from "@vd/core";
import { buildTimeline, FPS, HEIGHT, WIDTH, type PartProps, type Voiced } from "@vd/video";
import { StoryPart } from "@vd/video/player";
import { useEffect, useMemo, useRef, useState } from "react";
import { api, clock, type Assets } from "./api";

export const storyText = (story: Story) => story.scenes.map((s) => s.text.trim()).join(" ");
const texts = (story: Story) => [storyText(story), ...(story.recap ? [story.recap] : [])];

/** The parts as they will be rendered, timed by real speech when it exists. */
export function useTimeline(story: Story | null, assets: Assets | null, safeZones: boolean) {
  const [voiced, setVoiced] = useState<{ key: string; speech: Voiced[] | null } | null>(null);
  const key = story ? JSON.stringify([texts(story), story.voice]) : "";
  useEffect(() => {
    if (!story) return;
    let stale = false;
    const timer = setTimeout(() => {
      api.speech(texts(story), story.voice, false).then((speech) => { if (!stale) setVoiced({ key, speech }); }, () => {});
    }, 400);
    return () => { stale = true; clearTimeout(timer); };
  }, [key]);

  const speech = voiced?.key === key ? voiced.speech : null;
  const result = useMemo((): { parts: PartProps[]; error: string | null } => {
    if (!story) return { parts: [], error: null };
    try {
      const [main, recap] = speech ?? texts(story).map((t) => ({ src: null, ...estimateSpeech(t) }));
      const clip = (name: string) => {
        const found = assets?.clips.find((c) => c.name === name);
        return found ? `${found.url}#${found.duration}` : name;
      };
      const known = new Set(assets?.clips.map((c) => c.name));
      const parts = buildTimeline({
        story,
        speech: main!,
        recap: recap ?? null,
        music: assets?.music.find((m) => m.name === story.music)?.url ?? null,
        background: (name) => (known.has(name) ? clip(name) : ["starfield", "ice", "signal", "warp"].includes(name) ? name : "starfield"),
        showSafeZones: safeZones,
      });
      return { parts, error: null };
    } catch (e) {
      return { parts: [], error: (e as Error).message };
    }
  }, [story, speech, assets, safeZones]);
  return { ...result, key, checked: voiced?.key === key, voiced: !!speech, setSpeech: (s: Voiced[] | null) => setVoiced({ key, speech: s }) };
}

type Props = {
  story: Story;
  timeline: ReturnType<typeof useTimeline>;
  /** Jump to this moment; a new object jumps again. */
  seek: { part: number; time: number } | null;
  safeZones: boolean;
  onSafeZones: (on: boolean) => void;
};

export function Preview({ story, timeline, seek, safeZones, onSafeZones }: Props) {
  const { parts, error, voiced, checked, key } = timeline;
  const [part, setPart] = useState(1);
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState<{ key: string; message: string } | null>(null);
  const player = useRef<PlayerRef>(null);
  const current = parts[Math.min(part, parts.length) - 1];

  useEffect(() => { if (seek) setPart(seek.part); }, [seek]);
  useEffect(() => {
    if (seek && current?.part === seek.part) player.current?.seekTo(Math.round(seek.time * FPS) + 6);
  }, [seek, current?.part]);

  const paid = story.voice.startsWith("elevenlabs:");
  const letters = texts(story).join("").length;
  const speak = async () => {
    setMaking(true);
    setFailed(null);
    await api.speech(texts(story), story.voice, true).then(timeline.setSpeech, (e: Error) => setFailed({ key, message: e.message }));
    setMaking(false);
  };
  const problem = failed?.key === key ? failed.message : null;
  // Voices made on this computer are free, so they come by themselves once typing stops.
  const byItself = !paid && !problem && story.scenes.every((x) => x.text.trim());
  const latest = useRef(speak);
  latest.current = speak;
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
            acknowledgeRemotionLicense
            style={{ width: "100%", height: "100%" }}
          />
        ) : null}
      </div>
      {error ? <Alert color="red">{error}</Alert> : null}
      {voiced || !checked ? null : byItself ? (
        <Group gap="xs" role="status"><Loader size="xs" /><Text size="sm">Making the voice{letters > 3000 ? ", which can take a few minutes for a story this long" : ""}. The preview is silent until it's ready.</Text></Group>
      ) : (
        <>
          {problem ? <Alert color="red" title="Couldn't make the voice">{problem}</Alert> : null}
          <Button onClick={speak} loading={making}>{problem ? "Try again" : "Add the voice"}</Button>
          <Text size="sm">
            The preview is silent until the voice is made.{paid ? ` It uses about ${letters.toLocaleString()} ElevenLabs characters, once.` : ""}
          </Text>
        </>
      )}
      <Switch label="Show what TikTok covers" checked={safeZones} onChange={(e) => onSafeZones(e.currentTarget.checked)} />
    </Stack>
  );
}
