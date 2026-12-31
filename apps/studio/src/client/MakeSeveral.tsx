import { ActionIcon, Alert, Button, Checkbox, Group, Modal, Stack, Switch, Text, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconMovie } from "@tabler/icons-react";
import { canPay, creditsFor, FIRST_LINE, isPaid, spokenLines, storySchema } from "@vd/core";
import { useEffect, useRef, useState } from "react";
import { api, showError, type Health, type StoryInfo } from "./api";
import { Loading } from "./Loading";

type Row = StoryInfo & { letters: number; problem: string | null; made: { video: boolean; draft: boolean } };
type Props = { stories: StoryInfo[]; health: Health | null; onQueued: () => Promise<void> };

/** Queue videos of many stories in one go. */
export function MakeSeveral({ stories, health, onQueued }: Props) {
  const [opened, setOpened] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [draft, setDraft] = useState(false);
  const [music, setMusic] = useState(true);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);

  const load = async () => {
    const mine = ++request.current;
    setRows(null);
    setChosen([]);
    try {
      const runs = await api.runs();
      const found = await Promise.all(
        stories.map(async (s): Promise<Row> => {
          const has = (d: boolean) => runs.some((r) => r.slug === s.slug && r.version === s.version && r.draft === d);
          const row = {
            ...s,
            letters: 0,
            problem: null as string | null,
            made: { video: has(false), draft: has(true) },
          };
          const { story } = await api.story(s.slug);
          if (!storySchema.safeParse(story).success) return { ...row, problem: "Has a mistake in it. Open it to see" };
          if (story.scenes.some((x) => x.text.trim() === FIRST_LINE)) return { ...row, problem: "Not written yet" };
          const { story: lines, recap } = spokenLines(story);
          const all = recap ? [...lines, recap] : lines;
          const { speech, letters } = await api.speech(all, false);
          const problem = speech
            ? null
            : letters && health && !health.elevenlabs
              ? "Needs an ElevenLabs key"
              : health?.speech === false && all.some((l) => !isPaid(l.voice))
                ? "The Kokoro voice service isn't running yet"
                : null;
          return { ...row, letters, problem };
        }),
      );
      if (mine === request.current) setRows(found);
    } catch (e) {
      if (mine === request.current) {
        setOpened(false);
        showError("Couldn't look up your stories")(e as Error);
      }
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it opens or closes
  useEffect(() => {
    if (opened) void load();
    else request.current++;
  }, [opened]);

  const madeOf = (r: Row) => (draft ? r.made.draft : r.made.video);
  const free = rows?.filter((r) => !madeOf(r) && !r.problem) ?? [];
  const picked = free.filter((r) => chosen.includes(r.slug));
  const letters = picked.reduce((n, r) => n + r.letters, 0);
  const short = letters > 0 && !!health && !canPay(health, letters);
  const start = async () => {
    setBusy(true);
    let queued = 0;
    for (const r of picked)
      await api.makeVideo(r.slug, { draft, music, background: null }, false).then(
        () => {
          queued++;
        },
        showError(`Couldn't make “${r.title}”`),
      );
    await onQueued();
    setBusy(false);
    if (!queued) return void load();
    setOpened(false);
    notifications.show({
      title: queued === 1 ? "1 video added to the queue" : `${queued} videos added to the queue`,
      message: "They're made one after another.",
    });
    location.hash = "/videos";
  };
  return (
    <>
      <Tooltip label="Make several videos">
        <ActionIcon
          variant="default"
          size={36}
          aria-label="Make several videos"
          disabled={!stories.length}
          onClick={() => setOpened(true)}
        >
          <IconMovie size={18} />
        </ActionIcon>
      </Tooltip>
      <Modal
        opened={opened}
        onClose={() => {
          if (!busy) setOpened(false);
        }}
        title="Make several videos"
        size="lg"
      >
        {!rows ? (
          <Loading />
        ) : (
          <Stack>
            <Switch
              label="Quick drafts"
              description="Half size, with the areas TikTok covers marked in red."
              checked={draft}
              onChange={(e) => setDraft(e.currentTarget.checked)}
            />
            <Switch label="Include the music" checked={music} onChange={(e) => setMusic(e.currentTarget.checked)} />
            {free.length > 1 ? (
              <Checkbox
                label="All of them"
                checked={picked.length === free.length}
                indeterminate={picked.length > 0 && picked.length < free.length}
                onChange={(e) => setChosen(e.currentTarget.checked ? free.map((r) => r.slug) : [])}
              />
            ) : null}
            <Stack gap="xs" role="group" aria-label="Stories">
              {rows.map((r) => (
                <Checkbox
                  key={r.slug}
                  label={r.title}
                  disabled={madeOf(r) || !!r.problem}
                  checked={picked.includes(r)}
                  description={
                    madeOf(r)
                      ? `This version already has a ${draft ? "quick draft" : "video"}`
                      : (r.problem ??
                        (r.letters
                          ? `About ${creditsFor(r.letters).toLocaleString()} ElevenLabs credits`
                          : "No credits needed"))
                  }
                  onChange={(e) => {
                    const on = e.currentTarget.checked;
                    setChosen((c) => (on ? [...c, r.slug] : c.filter((x) => x !== r.slug)));
                  }}
                />
              ))}
            </Stack>
            {short ? (
              <Alert color="yellow">
                {creditsFor(letters) > (health.credits ?? 0)
                  ? `These need about ${creditsFor(letters).toLocaleString()} ElevenLabs credits together, and you have ${health.credits?.toLocaleString()}.`
                  : `You have ${health.credits?.toLocaleString()} ElevenLabs credits left, too few to use its voices.`}{" "}
                Untick some, or switch them to free voices.
              </Alert>
            ) : null}
            <Group justify="space-between">
              <Text size="sm">
                {letters && !short ? `About ${creditsFor(letters).toLocaleString()} ElevenLabs credits in all.` : ""}
              </Text>
              <Button onClick={start} loading={busy} disabled={!picked.length || short}>
                {picked.length > 1 ? `Make ${picked.length} videos` : "Make video"}
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </>
  );
}
