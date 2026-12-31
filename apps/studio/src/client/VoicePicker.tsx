import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Modal,
  ScrollArea,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
} from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { IconPlayerPlay, IconPlayerStop, IconSearch, IconStar, IconStarFilled } from "@tabler/icons-react";
import {
  ADAM,
  canPay,
  creditsFor,
  FAVORITES,
  isPaid,
  spokenLines,
  storySchema,
  type Story,
  type Voice,
} from "@vd/core";
import { useEffect, useRef, useState } from "react";
import { api, showError, type Health, type Voices } from "./api";
import { Loading } from "./Loading";
import { PresetChoices } from "./Presets";

/** Something for the voices to read out. */
export const SAMPLE = storySchema.parse({
  title: "Sample",
  voice: "kokoro:af_heart",
  speed: 0.95,
  scenes: [{ text: "My sister stopped her own wedding to read out my bank statements. I had already sold the cake." }],
});

type Props = {
  story: Story;
  voices: Voices | null;
  health: Health | null;
  value: string | null;
  compact?: boolean;
  /** What the play buttons read, instead of the story's opening. */
  text?: string;
  /** Shown while no voice is chosen, and a way back to that. */
  none?: string;
  onPick: (id: string) => void;
  /** The preset that the voice came from. */
  preset?: string;
  /** Left out where presets have no use. */
  onPreset?: (preset: { name: string; voice: string; speed: number | null }) => void;
  onNone?: () => void;
};

export function VoicePicker({
  story,
  voices,
  health,
  value,
  compact,
  text,
  none,
  onPick,
  preset,
  onPreset,
  onNone,
}: Props) {
  const [opened, setOpened] = useState(false);
  const [search, setSearch] = useState("");
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const request = useRef(0);
  const what = text?.trim() ? "this line" : "this story's opening";
  const opening =
    text?.trim() ||
    story.scenes
      .slice(0, 3)
      .map((s) => s.text.trim())
      .join(" ")
      .slice(0, 400);
  const all = [...(voices?.elevenlabs ?? []), ...(voices?.kokoro ?? [])];
  const current = all.find((v) => v.id === value);

  // The key may not be allowed to list voices, and the usual one should still have a name.
  const shown = current?.name ?? (value === ADAM ? "Adam" : value);
  // Every word has to match, in any order: "british calm" finds George.
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = (list: Voice[]) =>
    list.filter((v) =>
      words.every((w) =>
        `${v.name} ${v.description}`
          .toLowerCase()
          .split(/[^\p{L}\p{N}]+/u)
          .some((x) => x.startsWith(w)),
      ),
    );
  const [stars, setStars] = useLocalStorage<string[]>({
    key: "favorite-voices",
    defaultValue: FAVORITES,
    getInitialValueInEffect: false,
  });
  const starred = (v: Voice) => stars.includes(v.id);
  const elevenlabs = matching(voices?.elevenlabs ?? []).filter((v) => !starred(v));
  const kokoro = matching(voices?.kokoro ?? []).filter((v) => !starred(v));
  const close = () => {
    stop();
    setOpened(false);
    setSearch("");
  };

  const stop = () => {
    request.current++;
    audio.current?.pause();
    setPlaying(null);
    setLoading(null);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it closes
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
  const readOpening = (v: Voice) =>
    play(v.id, async () => {
      // A character keeps the pace of the story around them.
      const lines = spokenLines({
        ...story,
        recap: undefined,
        characters: [{ name: "x", voice: v.id }],
        scenes: [{ text: opening, emphasis: [], breakAfter: false, character: "x" }],
        ...(compact ? {} : { voice: v.id }),
      });
      return (await api.speech(lines.story, true)).speech![0]![0]!.src!;
    });

  // Until the studio has looked, nothing is ruled out.
  const usable = !health || canPay(health);
  const canRead = !health || canPay(health, opening.length);
  // In the order they were starred, with any that can't be used right now last.
  const favorites = matching(all)
    .filter(starred)
    .sort(
      (a, b) =>
        Number(isPaid(a.id) && !usable) - Number(isPaid(b.id) && !usable) || stars.indexOf(a.id) - stars.indexOf(b.id),
    );
  const row = (v: Voice) => (
    <Group key={v.id} wrap="nowrap" gap="sm">
      <Tooltip label={isPaid(v.id) && !canRead ? "Not enough ElevenLabs credits" : `Read ${what}`}>
        <ActionIcon
          aria-label={`Hear ${v.name} read ${text?.trim() ? "this line" : "the opening"}`}
          size="lg"
          radius="xl"
          variant="light"
          loading={loading === v.id}
          disabled={isPaid(v.id) && !canRead}
          onClick={() => readOpening(v)}
        >
          {playing === v.id ? <IconPlayerStop size={18} /> : <IconPlayerPlay size={18} />}
        </ActionIcon>
      </Tooltip>
      <div style={{ flex: 1, minWidth: 0 }}>
        <Text fw={600}>{v.name}</Text>
        <Text size="sm" c="dimmed" lineClamp={2}>
          {starred(v) ? `${isPaid(v.id) ? "ElevenLabs" : "Free"}. ` : ""}
          {v.description}
        </Text>
        {v.sample ? (
          <Button
            size="compact-xs"
            ml={-7}
            variant="subtle"
            onClick={() => play(`${v.id}-sample`, async () => v.sample!)}
          >
            {playing === `${v.id}-sample` ? "Stop" : "Free sample"}
          </Button>
        ) : null}
      </div>
      <ActionIcon
        variant="subtle"
        aria-label={`Favorite ${v.name}`}
        aria-pressed={starred(v)}
        onClick={() => setStars((s) => (s.includes(v.id) ? s.filter((x) => x !== v.id) : [...s, v.id]))}
      >
        {starred(v) ? <IconStarFilled size={17} /> : <IconStar size={17} />}
      </ActionIcon>
      <Button
        size="xs"
        variant={v.id === value ? "filled" : "default"}
        disabled={isPaid(v.id) && !usable && v.id !== value}
        onClick={() => {
          onPick(v.id);
          close();
        }}
      >
        {v.id === value ? "Chosen" : "Choose"}
      </Button>
    </Group>
  );
  return (
    <>
      <div>
        {compact ? null : (
          <Text size="sm" fw={500} lh="22px">
            Narrator voice
          </Text>
        )}
        <Button
          variant="default"
          fullWidth={!compact}
          size={compact ? "xs" : "sm"}
          justify="space-between"
          onClick={() => setOpened(true)}
        >
          {compact
            ? `Voice: ${preset ?? shown?.split(" - ")[0]}`
            : value || !none
              ? `${preset ? `${preset}: ` : ""}${shown} (${value && isPaid(value) ? "ElevenLabs" : "Kokoro"})`
              : none}
        </Button>
      </div>
      <Modal
        opened={opened}
        onClose={close}
        title={compact ? "Choose a voice" : "Choose the narrator's voice"}
        size="lg"
        scrollAreaComponent={ScrollArea.Autosize}
      >
        {!voices ? (
          <Loading />
        ) : (
          <Stack>
            <TextInput
              autoFocus
              data-autofocus
              className="voice-search"
              aria-label="Search voices"
              placeholder="Search by name or style, such as deep or british"
              leftSection={<IconSearch size={16} />}
              value={search}
              onChange={(e) => setSearch(e.currentTarget.value)}
            />
            {words.length && !favorites.length && !elevenlabs.length && !kokoro.length ? (
              <Text role="status">No voices match “{search.trim()}”.</Text>
            ) : null}
            {onPreset && !words.length ? (
              <PresetChoices
                voices={voices}
                voice={value}
                chosen={preset}
                speed={compact ? null : (story.speed ?? null)}
                onChoose={(p) => {
                  onPreset(p);
                  close();
                }}
              />
            ) : null}
            {favorites.length ? <Title order={4}>Favorites</Title> : null}
            {favorites.map(row)}
            {elevenlabs.length || (!words.length && !none) || voices.problem ? (
              <Title order={4} mt={favorites.length ? "md" : 0}>
                ElevenLabs
              </Title>
            ) : null}
            {voices.problem ? (
              <Alert color="yellow">{voices.problem}</Alert>
            ) : elevenlabs.length && usable ? (
              <Text size="sm">
                The play button reads {what} and uses about {creditsFor(opening.length)} credits the first time for each
                voice.{health?.credits != null ? ` You have ${health.credits.toLocaleString()} left.` : ""}
              </Text>
            ) : null}
            {elevenlabs.length && !usable && health?.elevenlabs ? (
              <Alert color="yellow">
                You have {health.credits?.toLocaleString()} ElevenLabs credits left, too few to use these voices. They
                can be chosen again when your credits renew. The free samples still play.
              </Alert>
            ) : null}
            {elevenlabs.map(row)}
            {kokoro.length ? (
              <Title order={4} mt="md">
                Kokoro, free on this computer
              </Title>
            ) : null}
            {kokoro.map(row)}
            {none && onNone ? (
              <Button
                variant="subtle"
                onClick={() => {
                  onNone();
                  close();
                }}
              >
                {none}
              </Button>
            ) : null}
          </Stack>
        )}
      </Modal>
    </>
  );
}
