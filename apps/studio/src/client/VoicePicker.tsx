import { ActionIcon, Alert, Button, Group, Loader, Modal, ScrollArea, Stack, Text, Title, Tooltip } from "@mantine/core";
import { IconPlayerPlay, IconPlayerStop } from "@tabler/icons-react";
import type { Story, Voice } from "@vd/core";
import { useEffect, useRef, useState } from "react";
import { api, showError, type Voices } from "./api";

type Props = { story: Story; voices: Voices | null; onPick: (id: string) => void };

export function VoicePicker({ story, voices, onPick }: Props) {
  const [opened, setOpened] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);
  const opening = story.scenes.slice(0, 3).map((s) => s.text.trim()).join(" ").slice(0, 400);
  const all = [...(voices?.elevenlabs ?? []), ...(voices?.kokoro ?? [])];
  const current = all.find((v) => v.id === story.voice);

  const stop = () => {
    request.current++;
    audio.current?.pause();
    setPlaying(null);
    setLoading(null);
  };
  useEffect(() => stop, []);
  const play = async (key: string, source: () => Promise<string>) => {
    if (playing === key) return stop();
    stop();
    const mine = request.current;
    setLoading(key);
    try {
      const url = await source();
      if (mine !== request.current) return;
      audio.current = new Audio(url);
      audio.current.onended = () => setPlaying(null);
      await audio.current.play();
      setPlaying(key);
    } catch (e) {
      if (mine === request.current) showError("Couldn't play that voice")(e as Error);
    } finally {
      if (mine === request.current) setLoading(null);
    }
  };
  const readOpening = (v: Voice) => play(v.id, async () => (await api.speech([opening], v.id, true))![0]!.src!);

  const row = (v: Voice) => (
    <Group key={v.id} wrap="nowrap" gap="sm">
      <Tooltip label="Read this story's opening">
        <ActionIcon aria-label={`Hear ${v.name} read the opening`} size="lg" radius="xl" variant="light" loading={loading === v.id} onClick={() => readOpening(v)}>
          {playing === v.id ? <IconPlayerStop size={18} /> : <IconPlayerPlay size={18} />}
        </ActionIcon>
      </Tooltip>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Text fw={600}>{v.name}</Text>
        <Text size="sm" c="dimmed" lineClamp={2}>{v.description}</Text>
      </div>
      {v.sample ? (
        <Button size="xs" variant="subtle" onClick={() => play(`${v.id}-sample`, async () => v.sample!)}>
          {playing === `${v.id}-sample` ? "Stop" : "Free sample"}
        </Button>
      ) : null}
      <Button size="xs" variant={v.id === story.voice ? "filled" : "default"} onClick={() => { onPick(v.id); stop(); setOpened(false); }}>
        {v.id === story.voice ? "Chosen" : "Choose"}
      </Button>
    </Group>
  );
  return (
    <>
      <div>
        <Text size="sm" fw={500} lh="22px">Voice</Text>
        <Button variant="default" fullWidth justify="space-between" onClick={() => setOpened(true)}>
          {current ? `${current.name} (${story.voice.startsWith("kokoro:") ? "Kokoro" : "ElevenLabs"})` : story.voice}
        </Button>
      </div>
      <Modal opened={opened} onClose={() => { stop(); setOpened(false); }} title="Choose a voice" size="lg" scrollAreaComponent={ScrollArea.Autosize}>
        {!voices ? <Loader /> : (
          <Stack>
            <Title order={4}>ElevenLabs</Title>
            {voices.problem ? <Alert color="yellow">{voices.problem}</Alert> : (
              <Text size="sm">The play button reads this story's opening and uses {opening.length} characters the first time for each voice.</Text>
            )}
            {voices.elevenlabs.map(row)}
            <Title order={4} mt="md">Kokoro, free on this computer</Title>
            {voices.kokoro.map(row)}
          </Stack>
        )}
      </Modal>
    </>
  );
}
