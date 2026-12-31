import {
  ActionIcon,
  Alert,
  Autocomplete,
  Button,
  Checkbox,
  Collapse,
  Group,
  Menu,
  Modal,
  NumberInput,
  Select,
  Stack,
  Switch,
  TagsInput,
  Text,
  Textarea,
  TextInput,
  Tooltip,
  UnstyledButton,
  SegmentedControl,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import {
  IconArrowDown,
  IconArrowUp,
  IconDots,
  IconLock,
  IconFileImport,
  IconPlus,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import {
  canPay,
  CAPTION_STYLES,
  creditsFor,
  FIRST_LINE,
  isPaid,
  houseStyle,
  ILLUSTRATED,
  usesPictures,
  storySchema,
  withFreeVoices,
  type CaptionStyle,
  type Story,
} from "@vd/core";
import type { RunStatus } from "@vd/pipeline";
import { plainWord } from "@vd/video";
import { ANIMATED } from "@vd/video/player";
import { Fragment, lazy, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api, ChangedElsewhere, showError, useLoad, type Assets, type Health } from "./api";
import { Loading } from "./Loading";
import { AddStories } from "./AddStories";
import { BackgroundPicker } from "./BackgroundPicker";
import { ExportStories } from "./ExportStories";
import { MakeSeveral } from "./MakeSeveral";
import { PicturesPanel, ScenePicture, usePictures } from "./Pictures";
import { readMarks, sameMarks, withMarks } from "./emphasis";
import { RemixStory } from "./RemixStory";
import { SoundPicker, soundName } from "./SoundPicker";
import { Preview, useTimeline } from "./Preview";
import { SceneCost, SceneListen, useSceneAudio } from "./sceneAudio";
import { Versions } from "./Versions";
import { Characters, voicesUsed, WhoSelect, withNewCharacter } from "./Characters";
import { VoicePicker } from "./VoicePicker";

// The code editor is large, so it only loads when it's opened.
const JsonEditor = lazy(() => import("./JsonEditor"));

const CAPTION_NAMES: Record<CaptionStyle, string> = {
  classic: "Classic yellow",
  box: "Moving box",
  single: "One big word",
  clean: "Clean white",
};

const go = (slug: string) => {
  location.hash = `/stories/${encodeURIComponent(slug)}`;
};

const strip = (name: string) => {
  if (name === ILLUSTRATED) return "linear-gradient(#123c46, #d98a2b)";
  const look = ANIMATED[name];
  return look
    ? `linear-gradient(${look.glow[0]}, ${look.glow[1]})`
    : "repeating-linear-gradient(45deg, #5a6b85 0 6px, #7c8ba3 6px 12px)";
};

export function Stories({ slug, health, runs }: { slug: string | null; health: Health | null; runs: Runs }) {
  const list = useLoad(api.stories);
  const assets = useLoad(api.assets);
  const voices = useLoad(api.voices);
  const [opened, setOpened] = useState(0);
  const [importing, setImporting] = useState(false);
  /** On a narrow screen, the list is folded away until someone wants another story. */
  const [listed, setListed] = useState(false);
  const [fromChat, setFromChat] = useState(false);
  const open = list.data?.find((s) => s.slug === slug);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the open story, not every refresh of the list
  useEffect(() => {
    if (open) setFromChat(!!open.askedBy);
  }, [open?.slug, open?.askedBy]);
  const anyAsked = !!list.data?.some((s) => s.askedBy);
  const shown = list.data?.filter((s) => !anyAsked || !!s.askedBy === fromChat);
  const [query, setQuery] = useState("");
  const matching = shown?.filter((s) =>
    `${s.title} ${s.series?.name ?? ""} ${s.askedBy ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  useEffect(() => {
    const first = list.data?.find((s) => !s.askedBy) ?? list.data?.[0];
    if (!slug && first) location.replace(`#/stories/${encodeURIComponent(first.slug)}`);
  }, [slug, list.data]);

  const create = async () => {
    const chosen = (await api.settings().catch(() => null))?.newBackground;
    // The usual one if the clip has been deleted since.
    const there =
      chosen && (chosen === ILLUSTRATED || !!ANIMATED[chosen] || assets.data?.clips.some((x) => x.name === chosen));
    const made = await api
      .createStory({
        title: "Untitled story",
        ...houseStyle(!!health && canPay(health)),
        ...(there ? { background: chosen } : {}),
        scenes: [{ text: FIRST_LINE }],
      })
      .catch(showError("Couldn't create a story"));
    if (!made) return;
    await list.reload();
    go(made.slug);
  };
  return (
    <div className="studio">
      <Stack gap={4} component="nav" aria-label="Stories" className="story-nav" data-listed={listed || undefined}>
        <Group gap={6} wrap="nowrap">
          <Button px="sm" style={{ flex: 1 }} leftSection={<IconPlus size={16} />} onClick={create}>
            New
          </Button>
          <Tooltip label="Import JSON">
            <ActionIcon variant="default" size={36} aria-label="Import JSON" onClick={() => setImporting(true)}>
              <IconFileImport size={18} />
            </ActionIcon>
          </Tooltip>
          <MakeSeveral stories={list.data ?? []} health={health} onQueued={runs.reload} />
          <ExportStories />
        </Group>
        <Modal opened={importing} onClose={() => setImporting(false)} title="Import stories" size="lg">
          <Stack>
            <Text size="sm">
              Stories go straight into the studio. If one has the slug of a story you already have, it becomes that
              story's next version.
            </Text>
            <AddStories
              label="Story JSON"
              placeholder="Paste one story, or a list of them"
              onOpen={() => setImporting(false)}
              onAdded={(stories) => {
                void list.reload();
                // The open story just got a new version, so show that one.
                if (stories.some((s) => s.slug === slug && s.result === "new version")) setOpened((n) => n + 1);
              }}
            />
          </Stack>
        </Modal>
        <Button
          className="story-toggle"
          variant="default"
          mt="xs"
          aria-expanded={listed}
          onClick={() => setListed(!listed)}
        >
          {listed ? "Hide the list" : `All stories (${list.data?.length ?? 0})`}
        </Button>
        {anyAsked ? (
          <SegmentedControl
            className="story-list"
            aria-label="Which stories"
            fullWidth
            mt="xs"
            value={fromChat ? "chat" : "own"}
            onChange={(v) => setFromChat(v === "chat")}
            data={[
              { value: "own", label: "Yours" },
              { value: "chat", label: "From Telegram" },
            ]}
          />
        ) : null}
        {(shown?.length ?? 0) > 12 || query ? (
          <TextInput
            className="story-list"
            type="search"
            size="xs"
            aria-label="Search stories"
            placeholder="Search stories"
            leftSection={<IconSearch size={14} />}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
        ) : null}
        <div className="story-list story-items">
          {matching?.map((s) => (
            <UnstyledButton
              key={s.slug}
              className="story-link"
              data-active={s.slug === slug || undefined}
              onClick={() => {
                setListed(false);
                go(s.slug);
              }}
            >
              {s.title}
              {s.private ? <IconLock size={14} aria-label="Private" role="img" className="story-lock" /> : null}
              {s.series ? (
                <span className="story-series">
                  {s.series.name}, episode {s.series.episode}
                </span>
              ) : null}
              {s.askedBy ? <span className="story-series">Asked for by {s.askedBy}</span> : null}
            </UnstyledButton>
          ))}
        </div>
        {list.error ? <Alert color="red">{list.error}</Alert> : null}
        {list.data?.length === 0 ? <Text size="sm">No stories yet. Press New to start one.</Text> : null}
      </Stack>
      {slug ? (
        <Editor
          key={`${slug} ${opened}`}
          isPrivate={open ? open.private : null}
          onReload={() => {
            setOpened((n) => n + 1);
            void list.reload();
          }}
          slug={slug}
          assets={assets.data}
          reloadAssets={assets.reload}
          voices={voices.data}
          health={health}
          runs={runs}
          seriesNames={[...new Set(list.data?.flatMap((s) => s.series?.name ?? []) ?? [])]}
          onListChange={list.reload}
        />
      ) : null}
    </div>
  );
}

type Runs = ReturnType<typeof useLoad<RunStatus[]>>;
type EditorProps = {
  slug: string;
  /** Null until the list of stories has loaded. */
  isPrivate: boolean | null;
  runs: Runs;
  assets: Assets | null;
  reloadAssets: () => Promise<void>;
  voices: Parameters<typeof VoicePicker>[0]["voices"];
  health: Health | null;
  seriesNames: string[];
  onListChange: () => Promise<void>;
  /** Start the editor afresh from the database. */
  onReload: () => void;
};

function problemWith(story: Story): string | null {
  const result = storySchema.safeParse(story);
  if (result.success) return null;
  const issue = result.error.issues[0]!;
  if (issue.path[0] === "scenes" && typeof issue.path[1] === "number")
    return `scene ${issue.path[1] + 1} ${issue.message}`;
  if (issue.path[0] === "title") return "the story needs a title";
  if (issue.path[0] === "recap") return "the recap is blank";
  return issue.message;
}

function Editor({
  slug,
  isPrivate,
  assets,
  reloadAssets,
  voices,
  health,
  runs,
  seriesNames,
  onListChange,
  onReload,
}: EditorProps) {
  const [story, setStory] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"saved" | "saving" | "failed">("saved");
  const [selected, setSelected] = useState(0);
  const [panel, setPanel] = useState<"more" | "characters" | "pictures" | null>(null);
  const [seek, setSeek] = useState<{ part: number; time: number } | null>(null);
  const [safeZones, setSafeZones] = useState(false);
  const [leftover, setLeftover] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [editingJson, setEditingJson] = useState(false);
  const [remixing, setRemixing] = useState(false);
  const saved = useRef("");
  const pending = useRef<Story | null>(null);
  const deleted = useRef(false);
  const version = useRef(0);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [shownVersion, setShownVersion] = useState(0);
  const [conflict, setConflict] = useState<string | null>(null);

  useEffect(() => {
    api.story(slug).then(
      ({ story: s, version: v }) => {
        saved.current = JSON.stringify(s);
        version.current = v;
        setShownVersion(v);
        setStory(s);
      },
      (e: Error) => setError(e.message),
    );
  }, [slug]);

  const problem = useMemo(() => (story ? problemWith(story) : null), [story]);
  // One save at a time: each needs the version number the last one ended up with.
  const save = (s: Story): Promise<void> => {
    pending.current = null;
    const next = queue.current.catch(() => {}).then(() => write(s));
    queue.current = next;
    return next;
  };
  const write = async (s: Story) => {
    const text = JSON.stringify(s);
    if (deleted.current || text === saved.current) return;
    setSaving("saving");
    try {
      const { version: now } = await api.saveStory(slug, s, version.current);
      const before: Story = JSON.parse(saved.current);
      const titleChanged = before.title !== s.title || JSON.stringify(before.series) !== JSON.stringify(s.series);
      saved.current = text;
      version.current = now;
      setShownVersion(now);
      setSaving("saved");
      if (titleChanged) void onListChange();
    } catch (e) {
      setSaving("failed");
      if (e instanceof ChangedElsewhere) setConflict(e.message);
      else showError("Couldn't save the story")(e as Error);
      throw e;
    }
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: `save` is new on every render, and would start the wait again each time
  useEffect(() => {
    if (!story || problem || conflict || JSON.stringify(story) === saved.current) {
      pending.current = null;
      return;
    }
    pending.current = story;
    const timer = setTimeout(() => void save(story).catch(() => {}), 700);
    return () => clearTimeout(timer);
  }, [story, problem, conflict]);
  // Save what's left when switching to another story or page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it closes; each story has its own editor
  useEffect(
    () => () => {
      if (pending.current) void save(pending.current).catch(() => {});
    },
    [],
  );

  const shown = useDeferredValue(story);
  const valid = useRef<Story | null>(null);
  if (shown && !problemWith(shown)) valid.current = shown;
  const pictures = usePictures(valid.current);
  const timeline = useTimeline(valid.current, assets, safeZones, pictures.urls);
  const audio = useSceneAudio(story, () => void timeline.check());

  if (error) return <Alert color="red">{error}</Alert>;
  if (!story) return <Loading page />;

  const set = (change: Partial<Story>) => setStory((s) => ({ ...s!, ...change }));
  const setScene = (i: number, change: Partial<Story["scenes"][number]>) =>
    setStory((s) => ({ ...s!, scenes: s!.scenes.map((x, n) => (n === i ? { ...x, ...change } : x)) }));
  const setScenes = (scenes: Story["scenes"], select: number) => {
    set({ scenes });
    setSelected(select);
  };
  const move = (i: number, by: number) => {
    const scenes = [...story.scenes];
    [scenes[i], scenes[i + by]] = [scenes[i + by]!, scenes[i]!];
    setScenes(scenes, i + by);
  };

  /** Then they show without being asked for. */
  const picturesNeedYou =
    !pictures.ready || !!pictures.missing || !!pictures.error || !story.scenes.some((s) => s.picture);
  const cuts = partStarts(valid.current, timeline.parts);
  const manual = story.scenes.slice(0, -1).some((s) => s.breakAfter);
  const pick = (i: number) => {
    setSelected(i);
    const at = cuts.find((c) => c.scene === i);
    if (at && i !== selected) setSeek({ part: at.part, time: at.time });
  };
  const remove = () =>
    modals.openConfirmModal({
      title: `Delete “${story.title}”?`,
      children: <Text>The story can't be brought back. Videos you already made from it stay.</Text>,
      labels: { confirm: "Delete story", cancel: "Keep it" },
      confirmProps: { color: "red" },
      onConfirm: async () => {
        deleted.current = true;
        await api.deleteStory(slug).then(
          async () => {
            location.hash = "/stories";
            await onListChange();
          },
          (e) => {
            deleted.current = false;
            showError("Couldn't delete the story")(e);
          },
        );
      },
    });
  const copy = async () => {
    const made = await api
      .createStory({ ...story, title: `${story.title} (copy)` }, isPrivate ?? true)
      .catch(showError("Couldn't duplicate the story"));
    if (made) {
      await onListChange();
      go(made.slug);
    }
  };

  const nextEpisode = async () => {
    try {
      await finishSaving();
      const made = await api.nextEpisode(slug);
      await onListChange();
      go(made.slug);
    } catch (e) {
      showError("Couldn't start the next episode")(e as Error);
    }
  };

  const togglePrivate = async (value: boolean) => {
    const done = await api.setPrivate(slug, value).catch(showError("Couldn't change that"));
    if (!done) return;
    setLeftover(done.file);
    await onListChange();
  };

  const finishSaving = async () => {
    if (pending.current) await save(pending.current);
    await queue.current.catch(() => {});
  };

  return (
    <>
      <Stack gap="md">
        {conflict ? (
          <Alert color="yellow" title="This story was changed somewhere else">
            <Text size="sm" mb="sm">
              {conflict} Your last edits here aren't saved. Copy them first if you need them.
            </Text>
            <Button size="xs" onClick={onReload}>
              Load the current version
            </Button>
          </Alert>
        ) : null}
        <Group className="story-head" align="flex-start">
          {/* Grows with long titles, but a title is still one line of text. */}
          <Textarea
            aria-label="Title"
            className="story-title"
            autosize
            minRows={1}
            value={story.title}
            onChange={(e) => set({ title: e.currentTarget.value.replace(/\s*\n\s*/g, " ") })}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                e.currentTarget.blur();
              }
            }}
            variant="unstyled"
          />
          <Group gap="sm" wrap="nowrap">
            <Versions
              slug={slug}
              current={shownVersion}
              before={finishSaving}
              onSwitch={async () => {
                await onListChange();
                onReload();
              }}
            />
            <Button onClick={() => setMaking(true)} disabled={!!problem || !!conflict} size="md">
              Make video
            </Button>
            <Menu position="bottom-end">
              <Menu.Target>
                <ActionIcon variant="subtle" size={42} aria-label="More story actions">
                  <IconDots size={20} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item onClick={copy} disabled={!!problem}>
                  Duplicate story
                </Menu.Item>
                {story.series ? (
                  <Menu.Item onClick={() => void nextEpisode()} disabled={!!problem}>
                    Start the next episode
                  </Menu.Item>
                ) : (
                  <Menu.Item
                    onClick={() => {
                      set({ series: { name: story.title.trim().slice(0, 60) || "My series", episode: 1 } });
                      setPanel("more");
                    }}
                  >
                    Turn into a series
                  </Menu.Item>
                )}
                <Menu.Item onClick={() => setRemixing(true)} disabled={!!problem}>
                  Remix this story
                </Menu.Item>
                <Menu.Item onClick={() => setEditingJson(true)}>Edit as JSON</Menu.Item>
                <Menu.Item component="a" href={api.storyFile(slug)} download>
                  Download JSON
                </Menu.Item>
                <Menu.Item color="red" onClick={remove}>
                  Delete story
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>
        </Group>
        <Group justify="space-between" mt={-12} gap="xs">
          <Text size="sm" c={problem || saving === "failed" ? "red.8" : "dimmed"} role="status">
            {problem
              ? `Not saved yet: ${problem}`
              : saving === "saving"
                ? "Saving"
                : saving === "failed"
                  ? "Not saved. Your next change will try again."
                  : "All changes saved"}
          </Text>
          <Switch
            label="Private"
            title="Left out of exports, so it doesn't end up in git"
            checked={!!isPrivate}
            disabled={isPrivate === null}
            onChange={(e) => void togglePrivate(e.currentTarget.checked)}
          />
        </Group>
        {isPrivate && leftover ? (
          <Alert color="yellow" title="A copy is still in the project">
            stories/{leftover} was there before you made this private. Delete that file before you commit. If it was
            committed already, it's also in the git history.
          </Alert>
        ) : null}
        <div className="pickers">
          <VoicePicker
            story={story}
            voices={voices}
            health={health}
            value={story.voice}
            preset={story.preset}
            onPick={(voice) => set({ voice, preset: undefined })}
            onPreset={(p) => set({ voice: p.voice, preset: p.name, speed: p.speed ?? undefined })}
          />
          <BackgroundPicker
            label="Background"
            value={story.background}
            assets={assets}
            reloadAssets={reloadAssets}
            ownScenes={story.scenes.filter((s) => s.background && s.background !== story.background).length}
            onPick={(background, everyScene) =>
              background &&
              set({
                background,
                ...(everyScene ? { scenes: story.scenes.map((s) => ({ ...s, background: undefined })) } : {}),
              })
            }
          />
          <Select
            label="Music"
            labelProps={{ lh: "22px", style: { display: "block" } }}
            placeholder="No music"
            clearable
            data={[...new Set([...(assets?.music.map((m) => m.name) ?? []), ...(story.music ? [story.music] : [])])]}
            value={story.music ?? null}
            onChange={(v) => set({ music: v ?? undefined })}
          />
          <Select
            label="Captions"
            labelProps={{ lh: "22px", style: { display: "block" } }}
            allowDeselect={false}
            data={CAPTION_STYLES.map((value) => ({ value, label: CAPTION_NAMES[value] }))}
            value={story.captions ?? "classic"}
            onChange={(v) => set({ captions: v && v !== "classic" ? (v as CaptionStyle) : undefined })}
          />
        </div>
        <div>
          <Group gap={6} role="group" aria-label="More about this story">
            {(
              [
                ["characters", `Characters${story.characters?.length ? ` (${story.characters.length})` : ""}`],
                ...(usesPictures(story) ? [["pictures", "Pictures"]] : []),
                ["more", "More settings"],
              ] as ["more" | "characters" | "pictures", string][]
            ).map(([id, label]) => (
              <Button
                key={id}
                size="compact-md"
                variant={panel === id ? "filled" : "light"}
                aria-expanded={panel === id}
                onClick={() => setPanel(panel === id ? null : id)}
              >
                {label}
              </Button>
            ))}
          </Group>
          <Collapse expanded={panel === "more"}>
            <Stack gap="sm" pt="sm">
              <NumberInput
                label="Speaking speed"
                description="1 is the voice's normal pace. 0.85 is unhurried."
                min={0.7}
                max={1.2}
                step={0.05}
                decimalScale={2}
                clampBehavior="strict"
                value={story.speed ?? 1}
                onChange={(v) =>
                  typeof v === "number" && v >= 0.7 && v <= 1.2 && set({ speed: v === 1 ? undefined : v })
                }
              />
              <Textarea
                label="Recap"
                description="Read aloud at the start of every part after the first."
                autosize
                value={story.recap ?? ""}
                onChange={(e) => set({ recap: e.currentTarget.value || undefined })}
              />
              <TagsInput
                label="Hashtags"
                description="Press Enter after each one."
                value={story.hashtags}
                onChange={(tags) =>
                  set({ hashtags: [...new Set(tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))] })
                }
              />
              <Group grow align="flex-start">
                <Autocomplete
                  label="Series"
                  description="Leave empty if it stands alone."
                  data={seriesNames}
                  maxLength={60}
                  value={story.series?.name ?? ""}
                  onChange={(name) => set({ series: name ? { name, episode: story.series?.episode ?? 1 } : undefined })}
                />
                <NumberInput
                  label="Episode"
                  description="Shown under the title."
                  min={1}
                  allowDecimal={false}
                  disabled={!story.series}
                  value={story.series?.episode ?? ""}
                  onChange={(v) =>
                    story.series && typeof v === "number" && v >= 1 && set({ series: { ...story.series, episode: v } })
                  }
                />
              </Group>
              <Group grow align="flex-end">
                <NumberInput
                  label="Aim for this many seconds per part"
                  min={5}
                  disabled={manual}
                  value={story.split.targetSeconds}
                  onChange={(v) =>
                    typeof v === "number" && v > 0 && set({ split: { ...story.split, targetSeconds: v } })
                  }
                />
                <NumberInput
                  label="Never go under"
                  min={1}
                  disabled={manual}
                  value={story.split.minSeconds}
                  onChange={(v) => typeof v === "number" && v > 0 && set({ split: { ...story.split, minSeconds: v } })}
                />
              </Group>
              {manual ? (
                <Text size="sm">You've placed the part breaks yourself, so these lengths aren't used.</Text>
              ) : null}
            </Stack>
          </Collapse>
        </div>
        {usesPictures(story) && (panel === "pictures" || picturesNeedYou) ? (
          <PicturesPanel story={story} pictures={pictures} onChange={set} />
        ) : null}
        {panel === "characters" ? <Characters story={story} voices={voices} health={health} onChange={set} /> : null}
        <div>
          {story.scenes.map((s, i) => {
            const next = cuts.find((c) => c.scene === i + 1);
            const cut = i < story.scenes.length - 1 && (manual ? s.breakAfter : !!next?.first);
            const partNumber = manual
              ? story.scenes.slice(0, i + 1).filter((x) => x.breakAfter).length + 1
              : next?.part;
            return (
              // biome-ignore lint/suspicious/noArrayIndexKey: scenes have no id, and a key from their text would lose the focus while typing
              <Fragment key={i}>
                <SceneRow
                  story={story}
                  onNewCharacter={() =>
                    setStory((x) => {
                      const { characters, name } = withNewCharacter(x!, voices);
                      return {
                        ...x!,
                        characters,
                        scenes: x!.scenes.map((y, n) => (n === i ? { ...y, character: name } : y)),
                      };
                    })
                  }
                  scene={s}
                  index={i}
                  background={s.background ?? story.background}
                  selected={i === selected}
                  onSelect={() => pick(i)}
                  onChange={(c) => setScene(i, c)}
                  assets={assets}
                  reloadAssets={reloadAssets}
                  listen={<SceneListen audio={audio} index={i} disabled={!/[\p{L}\p{N}]/u.test(s.text)} />}
                  picture={
                    (s.background ?? story.background) === ILLUSTRATED ? (
                      <ScenePicture
                        picture={s.picture}
                        url={pictures.urls[i] ?? null}
                        drawing={pictures.drawing > 0}
                        first={i === 0}
                        onChange={(picture) => setScene(i, { picture })}
                        onDraw={(picture) => {
                          setScene(i, { picture });
                          void pictures.draw({
                            ...story,
                            scenes: story.scenes.map((x, n) => (n === i ? { ...x, picture } : x)),
                          });
                        }}
                      />
                    ) : null
                  }
                  tools={
                    <>
                      <ActionIcon
                        variant="subtle"
                        aria-label="Move scene up"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        <IconArrowUp size={17} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        aria-label="Move scene down"
                        disabled={i === story.scenes.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        <IconArrowDown size={17} />
                      </ActionIcon>
                      <ActionIcon
                        variant="subtle"
                        color="red"
                        aria-label="Delete scene"
                        disabled={story.scenes.length === 1}
                        onClick={() =>
                          setScenes(
                            story.scenes.filter((_, n) => n !== i),
                            Math.max(0, i - 1),
                          )
                        }
                      >
                        <IconTrash size={17} />
                      </ActionIcon>
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        onClick={() =>
                          setScenes(
                            [
                              ...story.scenes.slice(0, i + 1),
                              { text: "", emphasis: [], breakAfter: false },
                              ...story.scenes.slice(i + 1),
                            ],
                            i + 1,
                          )
                        }
                      >
                        Add scene below
                      </Button>
                      {i < story.scenes.length - 1 ? (
                        <Button
                          size="compact-sm"
                          variant="subtle"
                          onClick={() => setScene(i, { breakAfter: !s.breakAfter })}
                        >
                          {s.breakAfter ? "Remove part break" : "End the part here"}
                        </Button>
                      ) : null}
                    </>
                  }
                />
                {cut ? (
                  <div className="cut">
                    Part {partNumber} starts here{manual ? "" : " (automatic)"}
                  </div>
                ) : null}
              </Fragment>
            );
          })}
        </div>
      </Stack>
      <SceneCost audio={audio} health={health} />
      {valid.current ? (
        <Preview
          quiet={!!audio.now}
          story={valid.current}
          timeline={timeline}
          health={health}
          onFreeVoices={() =>
            setStory((s) =>
              withFreeVoices(s!, (id) =>
                /\b(female|woman)\b/i.test(voices?.elevenlabs.find((v) => v.id === id)?.description ?? ""),
              ),
            )
          }
          seek={seek}
          safeZones={safeZones}
          onSafeZones={setSafeZones}
        />
      ) : null}
      {remixing ? <RemixStory slug={slug} before={finishSaving} onClose={() => setRemixing(false)} /> : null}
      <Suspense>
        {editingJson ? (
          <JsonEditor
            slug={slug}
            before={finishSaving}
            onClose={() => setEditingJson(false)}
            onSaved={async () => {
              await onListChange();
              onReload();
            }}
          />
        ) : null}
      </Suspense>
      <MakeVideo
        opened={making}
        onClose={() => setMaking(false)}
        story={story}
        slug={slug}
        assets={assets}
        reloadAssets={reloadAssets}
        health={health}
        voiced={timeline.voiced}
        letters={timeline.letters}
        version={shownVersion}
        runs={runs}
        save={() => save(story)}
      />
    </>
  );
}

/** Where each scene starts: its part, the time within it, and whether it opens the part. */
function partStarts(story: Story | null, parts: ReturnType<typeof useTimeline>["parts"]) {
  const out: { scene: number; part: number; time: number; first: boolean }[] = [];
  if (!story) return out;
  let scene = 0;
  for (const p of parts) {
    // Each part's own words come after its recap.
    const recapWords = p.part > 1 && story.recap ? story.recap.split(/\s+/).filter((w) => plainWord(w)).length : 0;
    let at = recapWords;
    let first = true;
    while (scene < story.scenes.length && at < p.words.length) {
      out.push({ scene, part: p.part, time: p.words[at]!.start, first });
      at += story.scenes[scene]!.text.split(/\s+/).filter((w) => plainWord(w)).length;
      scene++;
      first = false;
    }
  }
  return out;
}

type RowProps = {
  story: Story;
  onNewCharacter: () => void;
  scene: Story["scenes"][number];
  index: number;
  background: string;
  selected: boolean;
  onSelect: () => void;
  onChange: (change: Partial<Story["scenes"][number]>) => void;
  assets: Assets | null;
  reloadAssets: () => Promise<void>;
  listen: React.ReactNode;
  picture: React.ReactNode;
  tools: React.ReactNode;
};

function SceneRow({
  story,
  onNewCharacter,
  scene,
  index,
  background,
  selected,
  onSelect,
  onChange,
  assets,
  reloadAssets,
  listen,
  picture,
  tools,
}: RowProps) {
  // Kept as typed, as long as it still says what the scene says.
  const [typed, setTyped] = useState<string | null>(null);
  const shown = typed !== null && sameMarks(readMarks(typed), scene) ? typed : withMarks(scene);
  const strong = new Set(scene.emphasis.map(plainWord));
  const words = scene.text.split(/\s+/).filter((w) => plainWord(w));
  const toggle = (w: string) => {
    const word = plainWord(w);
    onChange({
      emphasis: strong.has(word) ? scene.emphasis.filter((x) => plainWord(x) !== word) : [...scene.emphasis, word],
    });
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: only follows the focus of the fields inside
    <div className={`scene${selected ? " selected" : ""}`} onFocus={onSelect}>
      <div className="strip" style={{ background: strip(background) }} />
      <div className="scene-body">
        {scene.character || scene.sound ? (
          <Text size="xs" fw={600} c="dimmed">
            {[scene.character, scene.sound && `${soundName(scene.sound)} sound`].filter(Boolean).join(", ")}
          </Text>
        ) : null}
        <Textarea
          aria-label={`Scene ${index + 1}`}
          placeholder="What happens next?"
          variant="unstyled"
          autosize
          minRows={1}
          value={shown}
          onChange={(e) => {
            setTyped(e.currentTarget.value);
            onChange(readMarks(e.currentTarget.value));
          }}
          onBlur={() => setTyped(null)}
        />
        {selected ? (
          <Stack gap="xs" pt={6}>
            {words.length ? (
              <Group gap={5} role="group" aria-label="Words to show in red">
                <Text size="sm" mr={4}>
                  Red words, or type *word*:
                </Text>
                {words.map((w, i) => (
                  <UnstyledButton
                    // biome-ignore lint/suspicious/noArrayIndexKey: the same word can be there twice
                    key={i}
                    className="word"
                    aria-pressed={strong.has(plainWord(w))}
                    onClick={() => toggle(w)}
                  >
                    {w}
                  </UnstyledButton>
                ))}
              </Group>
            ) : null}
            {picture}
            <Group gap={4}>
              <WhoSelect
                story={story}
                value={scene.character ?? null}
                onChange={(character) => onChange({ character })}
                onNew={onNewCharacter}
              />
              <BackgroundPicker
                compact
                none="Same as the story"
                value={scene.background ?? null}
                assets={assets}
                reloadAssets={reloadAssets}
                onPick={(v) => onChange({ background: v ?? undefined })}
              />
              <SoundPicker sound={scene.sound} soundAt={scene.soundAt} assets={assets} onChange={onChange} />
              {tools}
            </Group>
          </Stack>
        ) : null}
      </div>
      {listen}
    </div>
  );
}

type MakeProps = {
  version: number;
  runs: Runs;
  opened: boolean;
  onClose: () => void;
  story: Story;
  slug: string;
  assets: Assets | null;
  reloadAssets: () => Promise<void>;
  health: Health | null;
  voiced: boolean;
  letters: number;
  save: () => Promise<void>;
};

function MakeVideo({
  opened,
  onClose,
  story,
  slug,
  assets,
  reloadAssets,
  health,
  voiced,
  letters,
  version,
  runs,
  save,
}: MakeProps) {
  const [draft, setDraft] = useState(false);
  const [music, setMusic] = useState(true);
  const [background, setBackground] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [again, setAgain] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: any of these makes it a different video
  useEffect(() => setAgain(false), [opened, draft, version]);
  // This version can't have changed since, so another video would be a copy.
  const there = runs.data?.find((r) => r.slug === slug && r.version === version && r.draft === draft);
  const kind = draft ? "quick draft" : "video";
  const paid = voicesUsed(story).some((v) => v && isPaid(v));
  const free = voicesUsed(story).some((v) => v && !isPaid(v));
  const blocked = voiced
    ? null
    : paid && health?.elevenlabs === false
      ? "This story uses an ElevenLabs voice. Add your key to the .env file and restart the studio, or choose a Kokoro voice."
      : letters && health && !canPay(health, letters)
        ? `Not enough ElevenLabs credits: this needs about ${creditsFor(letters).toLocaleString()} and you have ${health.credits?.toLocaleString()} left. Close this and switch to free voices under the preview.`
        : free && health?.speech === false
          ? "The Kokoro voice service isn't running yet. It can take a few seconds after the studio starts."
          : null;
  const start = async () => {
    setBusy(true);
    try {
      await save();
      await api.makeVideo(slug, { draft, music, background }, again);
      await runs.reload();
      onClose();
      notifications.show({ title: "Video added to the queue", message: story.title });
      location.hash = "/videos";
    } catch (e) {
      showError("Couldn't make the video")(e as Error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal opened={opened} onClose={onClose} title={`Make “${story.title}”`}>
      <Stack>
        <Switch
          label="Quick draft"
          description="Half size, with the areas TikTok covers marked in red."
          checked={draft}
          onChange={(e) => setDraft(e.currentTarget.checked)}
        />
        {story.music ? (
          <Switch
            label="Include the music"
            description="Turn off if you'll add a sound in TikTok."
            checked={music}
            onChange={(e) => setMusic(e.currentTarget.checked)}
          />
        ) : null}
        <BackgroundPicker
          label="Background for this video"
          none="As set in the story"
          value={background}
          assets={assets}
          reloadAssets={reloadAssets}
          onPick={setBackground}
        />
        {blocked ? <Alert color="yellow">{blocked}</Alert> : null}
        {letters && !voiced && !blocked ? (
          <Text size="sm">
            Uses about {creditsFor(letters).toLocaleString()} ElevenLabs credits. Anything you already have is used
            again.
          </Text>
        ) : null}
        {there ? (
          <Alert
            color="yellow"
            title={
              there.state === "ready"
                ? `Version ${version} already has a ${kind}`
                : there.state === "failed"
                  ? `The ${kind} of version ${version} needs attention`
                  : `Version ${version} is already being made into a ${kind}`
            }
          >
            <Text size="sm" mb="sm">
              <a href="#/videos">See it on the Videos page</a>
              {there.state === "failed"
                ? ", where you can try again."
                : ". To get a different one, change the story first."}
            </Text>
            <Checkbox
              label="Make another one anyway"
              checked={again}
              onChange={(e) => setAgain(e.currentTarget.checked)}
            />
          </Alert>
        ) : null}
        <Button onClick={start} loading={busy} disabled={!!blocked || (!!there && !again)}>
          {there ? "Make it again" : "Make video"}
        </Button>
      </Stack>
    </Modal>
  );
}
