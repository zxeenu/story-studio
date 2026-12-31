import { ActionIcon, Button, Group, Modal, Stack, Text, Tooltip } from "@mantine/core";
import { IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react";
import { canPay, creditsFor, sceneLine, type Story } from "@vd/core";
import { useEffect, useRef, useState } from "react";
import { api, showError, type Health } from "./api";

type Line = NonNullable<ReturnType<typeof sceneLine>>;
export type SceneAudio = ReturnType<typeof useSceneAudio>;

/** Plays one scene at a time, making only the piece of the voiceover it's in. */
export function useSceneAudio(story: Story | null, onMade: () => void) {
  const [now, setNow] = useState<{ index: number; playing: boolean } | null>(null);
  const [ask, setAsk] = useState<{ index: number; line: Line; letters: number } | null>(null);
  const context = useRef<AudioContext | null>(null);
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const request = useRef(0);

  const stop = () => {
    request.current++;
    for (const s of sources.current) {
      s.onended = null;
      s.stop();
    }
    sources.current = [];
    setNow(null);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it closes
  useEffect(
    () => () => {
      stop();
      void context.current?.close();
    },
    [],
  );

  const run = async (index: number, line: Line, make: boolean) => {
    stop();
    const mine = request.current;
    const stale = () => mine !== request.current;
    // Browsers only allow sound that starts from a click.
    context.current ??= new AudioContext();
    const audio = context.current;
    void audio.resume();
    setNow({ index, playing: false });
    try {
      let { clips, letters } = await api.sceneSpeech(line.line, line.scene, make);
      if (stale()) return;
      if (!clips && letters) {
        setNow(null);
        setAsk({ index, line, letters });
        return;
      }
      if (!clips) clips = (await api.sceneSpeech(line.line, line.scene, true)).clips!;
      onMade();
      const buffers = await Promise.all(
        clips.map(async (c) => audio.decodeAudioData(await (await fetch(c.src)).arrayBuffer())),
      );
      if (stale()) return;
      let at = audio.currentTime + 0.05;
      sources.current = clips.map((c, i) => {
        const source = audio.createBufferSource();
        source.buffer = buffers[i]!;
        source.connect(audio.destination);
        source.start(at, c.start, c.end - c.start);
        at += c.end - c.start;
        return source;
      });
      sources.current.at(-1)!.onended = () => {
        if (!stale()) stop();
      };
      setNow({ index, playing: true });
    } catch (e) {
      if (!stale()) {
        stop();
        showError("Couldn't play that scene")(e as Error);
      }
    }
  };
  const toggle = (index: number) => {
    if (now?.index === index) return stop();
    const line = story && sceneLine(story, index);
    if (line) void run(index, line, false);
  };
  return {
    now,
    ask,
    toggle,
    stop,
    dismiss: () => setAsk(null),
    accept: () => {
      if (ask) {
        setAsk(null);
        void run(ask.index, ask.line, true);
      }
    },
  };
}

export function SceneListen({ audio, index, disabled }: { audio: SceneAudio; index: number; disabled: boolean }) {
  const mine = audio.now?.index === index ? audio.now : null;
  // Taking the focus would select the scene, and the list would shift under the mouse before the click lands.
  return (
    <Tooltip label={mine?.playing ? "Stop" : "Listen to this scene"} openDelay={400}>
      <ActionIcon
        className="scene-listen"
        variant="subtle"
        radius="xl"
        aria-label={mine?.playing ? `Stop scene ${index + 1}` : `Listen to scene ${index + 1}`}
        disabled={disabled}
        loading={!!mine && !mine.playing}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => audio.toggle(index)}
      >
        {mine?.playing ? <IconPlayerStop size={17} /> : <IconPlayerPlay size={17} />}
      </ActionIcon>
    </Tooltip>
  );
}

/** Asks before an ElevenLabs voice uses credits. */
export function SceneCost({ audio, health }: { audio: SceneAudio; health: Health | null }) {
  // Keeps its words while it closes.
  const last = useRef(audio.ask);
  if (audio.ask) last.current = audio.ask;
  const letters = last.current?.letters ?? 0;
  const enough = !health || canPay(health, letters);
  return (
    <Modal opened={!!audio.ask} onClose={audio.dismiss} title={`Listen to scene ${(last.current?.index ?? 0) + 1}`}>
      <Stack>
        <Text>
          {enough
            ? `This makes the scene and the ones around it, for about ${creditsFor(letters).toLocaleString()} ElevenLabs credits${health?.credits != null ? ` of your ${health.credits.toLocaleString()}` : ""}. It's saved, and the video uses the same recording unless you change those scenes.`
            : health?.elevenlabs
              ? `This needs about ${creditsFor(letters).toLocaleString()} ElevenLabs credits and you have ${health.credits?.toLocaleString()} left. Choose a free voice to listen.`
              : "This is an ElevenLabs voice, which needs a key in the .env file. Choose a free voice to listen."}
        </Text>
        <Group justify="flex-end">
          <Button variant="default" onClick={audio.dismiss}>
            {enough ? "Cancel" : "Close"}
          </Button>
          {enough ? <Button onClick={audio.accept}>Make it and listen</Button> : null}
        </Group>
      </Stack>
    </Modal>
  );
}
