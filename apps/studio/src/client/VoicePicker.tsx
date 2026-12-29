import { ActionIcon, Alert, Button, Group, Loader, Modal, ScrollArea, Stack, Text, TextInput, Title, Tooltip } from "@mantine/core";
import { IconPlayerPlay, IconPlayerStop, IconSearch } from "@tabler/icons-react";
import { houseStyle, isPaid, spokenLines, type Story, type Voice } from "@vd/core";
import { useEffect, useRef, useState } from "react";
import { api, showError, type Voices } from "./api";

type Props = {
  story: Story;
  voices: Voices | null;
  value: string | null;
  /** Text for having no voice of its own; leave out where one is required. */
  none?: string;
  compact?: boolean;
  /** What the play buttons read, instead of the story's opening. */
  text?: string;
  onPick: (id: string | null) => void;
};

export function VoicePicker({ story, voices, value, none, compact, text, onPick }: Props) {
  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);
  const what = text?.trim() ? "this line" : "this story's opening";
  const opening = text?.trim() || story.scenes.slice(0, 3).map((s) => s.text.trim()).join(" ").slice(0, 400);
  const all = [...(voices?.elevenlabs ?? []), ...(voices?.kokoro ?? [])];
  const current = all.find((v) => v.id === value);

  // The key may not be allowed to list voices, and the usual one should still have a name.
  const shown = current?.name ?? (value === houseStyle(true).voice ? "Adam" : value);
  // Every word has to match, in any order: "british calm" finds George.
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = (list: Voice[]) => list.filter((v) => words.every((w) => `${v.name} ${v.description}`.toLowerCase().split(/[^\p{L}\p{N}]+/u).some((x) => x.startsWith(w))));
  const elevenlabs = matching(voices?.elevenlabs ?? []);
  const kokoro = matching(voices?.kokoro ?? []);
  const close = () => { stop(); setOpened(false); setSearch(""); };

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
  const readOpening = (v: Voice) => play(v.id, async () => (await api.speech(spokenLines({ ...story, recap: undefined, scenes: [{ text: opening, emphasis: [], breakAfter: false, voice: v.id }], ...(text ? {} : { voice: v.id }) }).story, true)).speech![0]![0]!.src!);

  const row = (v: Voice) => (
    <Group key={v.id} wrap="nowrap" gap="sm">
      <Tooltip label={`Read ${what}`}>
        <ActionIcon aria-label={`Hear ${v.name} read ${text?.trim() ? "this line" : "the opening"}`} size="lg" radius="xl" variant="light" loading={loading === v.id} onClick={() => readOpening(v)}>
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
      <Button size="xs" variant={v.id === value ? "filled" : "default"} onClick={() => { onPick(v.id); close(); }}>
        {v.id === value ? "Chosen" : "Choose"}
      </Button>
    </Group>
  );
  return (
    <>
      <div>
        {compact ? null : <Text size="sm" fw={500} lh="22px">Voice</Text>}
        <Button variant="default" fullWidth={!compact} size={compact ? "xs" : "sm"} justify="space-between" onClick={() => setOpened(true)}>
          {compact ? `Voice: ${shown?.split(" - ")[0] ?? none}` : `${shown} (${value && isPaid(value) ? "ElevenLabs" : "Kokoro"})`}
        </Button>
      </div>
      <Modal opened={opened} onClose={close} title={compact ? "Who says this?" : "Choose a voice"} size="lg" scrollAreaComponent={ScrollArea.Autosize}>
        {!voices ? <Loader /> : (
          <Stack>
            <TextInput autoFocus data-autofocus className="voice-search" aria-label="Search voices" placeholder="Search by name or style, such as deep or british" leftSection={<IconSearch size={16} />} value={search} onChange={(e) => setSearch(e.currentTarget.value)} />
            {none && value ? <Button variant="default" onClick={() => { onPick(null); close(); }}>Use the narrator</Button> : null}
            {words.length && !elevenlabs.length && !kokoro.length ? <Text role="status">No voices match “{search.trim()}”.</Text> : null}
            {elevenlabs.length || !words.length || voices.problem ? <Title order={4}>ElevenLabs</Title> : null}
            {voices.problem ? <Alert color="yellow">{voices.problem}</Alert> : elevenlabs.length ? (
              <Text size="sm">The play button reads {what} and uses {opening.length} characters the first time for each voice.</Text>
            ) : null}
            {elevenlabs.map(row)}
            {kokoro.length ? <Title order={4} mt="md">Kokoro, free on this computer</Title> : null}
            {kokoro.map(row)}
          </Stack>
        )}
      </Modal>
    </>
  );
}
