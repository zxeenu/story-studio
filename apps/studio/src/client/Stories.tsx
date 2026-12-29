import {
  ActionIcon, Alert, Button, Collapse, Group, Loader, Menu, Modal, NumberInput, Select, SimpleGrid, Stack, Switch, TagsInput, Text, Textarea, TextInput, UnstyledButton,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconArrowDown, IconArrowUp, IconDots, IconPlus, IconTrash } from "@tabler/icons-react";
import { storySchema, type Story } from "@vd/core";
import { ANIMATED_NAMES, plainWord } from "@vd/video";
import { ANIMATED } from "@vd/video/player";
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api, showError, useLoad, type Assets, type Health } from "./api";
import { Preview, useTimeline } from "./Preview";
import { VoicePicker } from "./VoicePicker";

const LOOKS: Record<string, string> = { starfield: "Starfield", ice: "Ice", signal: "Red signal", warp: "Warp speed" };
const go = (slug: string) => { location.hash = `/stories/${encodeURIComponent(slug)}`; };

const backgrounds = (assets: Assets | null, current?: string) => {
  const clips = assets?.clips.map((c) => c.name) ?? [];
  if (current && !LOOKS[current] && !clips.includes(current)) clips.push(current);
  return [
    { group: "Animated", items: ANIMATED_NAMES.map((n) => ({ value: n, label: LOOKS[n] ?? n })) },
    ...(clips.length ? [{ group: "Your clips", items: clips.map((n) => ({ value: n, label: n })) }] : []),
  ];
};
const strip = (name: string) => {
  const look = ANIMATED[name];
  return look ? `linear-gradient(${look.glow[0]}, ${look.glow[1]})` : "repeating-linear-gradient(45deg, #5a6b85 0 6px, #7c8ba3 6px 12px)";
};

export function Stories({ slug, health }: { slug: string | null; health: Health | null }) {
  const list = useLoad(api.stories);
  const assets = useLoad(api.assets);
  const voices = useLoad(api.voices);
  useEffect(() => { if (!slug && list.data?.[0]) location.replace(`#/stories/${encodeURIComponent(list.data[0].slug)}`); }, [slug, list.data]);

  const create = async () => {
    const made = await api.createStory({ title: "Untitled story", voice: "kokoro:am_onyx", scenes: [{ text: "Write your opening line here." }] }).catch(showError("Couldn't create a story"));
    if (!made) return;
    await list.reload();
    go(made.slug);
  };
  return (
    <div className="studio">
      <Stack gap={4} component="nav" aria-label="Stories">
        <Button leftSection={<IconPlus size={16} />} onClick={create} mb="xs">New story</Button>
        {list.data?.map((s) => (
          <UnstyledButton key={s.slug} className="story-link" data-active={s.slug === slug || undefined} onClick={() => go(s.slug)}>
            {s.title}
          </UnstyledButton>
        ))}
        {list.error ? <Alert color="red">{list.error}</Alert> : null}
        {list.data?.length === 0 ? <Text size="sm">No stories yet. Start one with the button above.</Text> : null}
      </Stack>
      {slug ? <Editor key={slug} slug={slug} assets={assets.data} voices={voices.data} health={health} onListChange={list.reload} /> : null}
    </div>
  );
}

type EditorProps = {
  slug: string;
  assets: Assets | null;
  voices: Parameters<typeof VoicePicker>[0]["voices"];
  health: Health | null;
  onListChange: () => Promise<void>;
};

function problemWith(story: Story): string | null {
  const result = storySchema.safeParse(story);
  if (result.success) return null;
  const issue = result.error.issues[0]!;
  if (issue.path[0] === "scenes" && typeof issue.path[1] === "number") return `scene ${issue.path[1] + 1} ${issue.message}`;
  if (issue.path[0] === "title") return "the story needs a title";
  if (issue.path[0] === "recap") return "the recap is blank";
  return issue.message;
}

function Editor({ slug, assets, voices, health, onListChange }: EditorProps) {
  const [story, setStory] = useState<Story | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<"saved" | "saving" | "failed">("saved");
  const [selected, setSelected] = useState(0);
  const [settings, setSettings] = useState(false);
  const [seek, setSeek] = useState<{ part: number; time: number } | null>(null);
  const [safeZones, setSafeZones] = useState(false);
  const [making, setMaking] = useState(false);
  const saved = useRef("");
  const pending = useRef<Story | null>(null);
  const deleted = useRef(false);

  useEffect(() => {
    api.story(slug).then((s) => { saved.current = JSON.stringify(s); setStory(s); }, (e: Error) => setError(e.message));
  }, [slug]);

  const problem = useMemo(() => (story ? problemWith(story) : null), [story]);
  const save = async (s: Story) => {
    const text = JSON.stringify(s);
    pending.current = null;
    if (deleted.current || text === saved.current) return;
    setSaving("saving");
    try {
      await api.saveStory(slug, s);
      const titleChanged = JSON.parse(saved.current).title !== s.title;
      saved.current = text;
      setSaving("saved");
      if (titleChanged) void onListChange();
    } catch (e) {
      setSaving("failed");
      showError("Couldn't save the story")(e as Error);
      throw e;
    }
  };
  useEffect(() => {
    if (!story || problem || JSON.stringify(story) === saved.current) { pending.current = null; return; }
    pending.current = story;
    const timer = setTimeout(() => void save(story).catch(() => {}), 700);
    return () => clearTimeout(timer);
  }, [story, problem]);
  // Save what's left when switching to another story or page.
  useEffect(() => () => { if (pending.current) void save(pending.current).catch(() => {}); }, []);

  const shown = useDeferredValue(story);
  const valid = useRef<Story | null>(null);
  if (shown && !problemWith(shown)) valid.current = shown;
  const timeline = useTimeline(valid.current, assets, safeZones);

  if (error) return <Alert color="red">{error}</Alert>;
  if (!story) return <Loader />;

  const set = (change: Partial<Story>) => setStory((s) => ({ ...s!, ...change }));
  const setScene = (i: number, change: Partial<Story["scenes"][number]>) =>
    setStory((s) => ({ ...s!, scenes: s!.scenes.map((x, n) => (n === i ? { ...x, ...change } : x)) }));
  const setScenes = (scenes: Story["scenes"], select: number) => { set({ scenes }); setSelected(select); };
  const move = (i: number, by: number) => {
    const scenes = [...story.scenes];
    [scenes[i], scenes[i + by]] = [scenes[i + by]!, scenes[i]!];
    setScenes(scenes, i + by);
  };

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
        await api.deleteStory(slug).then(async () => { location.hash = "/stories"; await onListChange(); }, (e) => { deleted.current = false; showError("Couldn't delete the story")(e); });
      },
    });
  const copy = async () => {
    const made = await api.createStory({ ...story, title: `${story.title} (copy)` }).catch(showError("Couldn't duplicate the story"));
    if (made) { await onListChange(); go(made.slug); }
  };

  return (
    <>
      <Stack gap="md">
        <Group wrap="nowrap" align="flex-start">
          <TextInput aria-label="Title" value={story.title} onChange={(e) => set({ title: e.currentTarget.value })} variant="unstyled" style={{ flex: 1 }} styles={{ input: { fontSize: 28, fontWeight: 650, height: 42 } }} />
          <Button onClick={() => setMaking(true)} disabled={!!problem} size="md">Make video</Button>
          <Menu position="bottom-end">
            <Menu.Target><ActionIcon variant="subtle" size={42} aria-label="More story actions"><IconDots size={20} /></ActionIcon></Menu.Target>
            <Menu.Dropdown>
              <Menu.Item onClick={copy} disabled={!!problem}>Duplicate story</Menu.Item>
              <Menu.Item color="red" onClick={remove}>Delete story</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
        <Text size="sm" c={problem || saving === "failed" ? "red.8" : "dimmed"} mt={-12} role="status">
          {problem ? `Not saved yet: ${problem}` : saving === "saving" ? "Saving" : saving === "failed" ? "Not saved. Your next change will try again." : "All changes saved"}
        </Text>
        <SimpleGrid cols={{ base: 1, sm: 3 }}>
          <VoicePicker story={story} voices={voices} onPick={(voice) => set({ voice })} />
          <Select label="Background" data={backgrounds(assets, story.background)} value={story.background} onChange={(v) => v && set({ background: v })} allowDeselect={false} />
          <Select label="Music" placeholder="No music" clearable data={[...new Set([...(assets?.music.map((m) => m.name) ?? []), ...(story.music ? [story.music] : [])])]} value={story.music ?? null} onChange={(v) => set({ music: v ?? undefined })} />
        </SimpleGrid>
        <div>
          <Button variant="subtle" size="compact-sm" onClick={() => setSettings(!settings)} aria-expanded={settings}>{settings ? "Hide" : "Show"} recap, hashtags and part length</Button>
          <Collapse expanded={settings}>
            <Stack gap="sm" pt="sm">
              <Textarea label="Recap" description="Read aloud at the start of every part after the first." autosize value={story.recap ?? ""} onChange={(e) => set({ recap: e.currentTarget.value || undefined })} />
              <TagsInput label="Hashtags" description="Press Enter after each one." value={story.hashtags} onChange={(tags) => set({ hashtags: [...new Set(tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))] })} />
              <Group grow align="flex-end">
                <NumberInput label="Aim for this many seconds per part" min={5} disabled={manual} value={story.split.targetSeconds} onChange={(v) => typeof v === "number" && v > 0 && set({ split: { ...story.split, targetSeconds: v } })} />
                <NumberInput label="Never go under" min={1} disabled={manual} value={story.split.minSeconds} onChange={(v) => typeof v === "number" && v > 0 && set({ split: { ...story.split, minSeconds: v } })} />
              </Group>
              {manual ? <Text size="sm">You've placed the part breaks yourself, so these lengths aren't used.</Text> : null}
            </Stack>
          </Collapse>
        </div>
        <div>
          {story.scenes.map((s, i) => {
            const next = cuts.find((c) => c.scene === i + 1);
            const cut = i < story.scenes.length - 1 && (manual ? s.breakAfter : !!next?.first);
            const partNumber = manual ? story.scenes.slice(0, i + 1).filter((x) => x.breakAfter).length + 1 : next?.part;
            return (
              <Fragment key={i}>
                <SceneRow
                  scene={s}
                  index={i}
                  background={s.background ?? story.background}
                  selected={i === selected}
                  onSelect={() => pick(i)}
                  onChange={(c) => setScene(i, c)}
                  assets={assets}
                  tools={
                    <>
                      <ActionIcon variant="subtle" aria-label="Move scene up" disabled={i === 0} onClick={() => move(i, -1)}><IconArrowUp size={17} /></ActionIcon>
                      <ActionIcon variant="subtle" aria-label="Move scene down" disabled={i === story.scenes.length - 1} onClick={() => move(i, 1)}><IconArrowDown size={17} /></ActionIcon>
                      <ActionIcon variant="subtle" color="red" aria-label="Delete scene" disabled={story.scenes.length === 1} onClick={() => setScenes(story.scenes.filter((_, n) => n !== i), Math.max(0, i - 1))}><IconTrash size={17} /></ActionIcon>
                      <Button size="compact-sm" variant="subtle" onClick={() => setScenes([...story.scenes.slice(0, i + 1), { text: "", emphasis: [], breakAfter: false }, ...story.scenes.slice(i + 1)], i + 1)}>Add scene below</Button>
                      {i < story.scenes.length - 1 ? (
                        <Button size="compact-sm" variant="subtle" onClick={() => setScene(i, { breakAfter: !s.breakAfter })}>{s.breakAfter ? "Remove part break" : "End the part here"}</Button>
                      ) : null}
                    </>
                  }
                />
                {cut ? <div className="cut">Part {partNumber} starts here{manual ? "" : " (automatic)"}</div> : null}
              </Fragment>
            );
          })}
        </div>
      </Stack>
      {valid.current ? <Preview story={valid.current} timeline={timeline} seek={seek} safeZones={safeZones} onSafeZones={setSafeZones} /> : null}
      <MakeVideo opened={making} onClose={() => setMaking(false)} story={story} slug={slug} assets={assets} health={health} voiced={timeline.voiced} save={() => save(story)} />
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
  scene: Story["scenes"][number];
  index: number;
  background: string;
  selected: boolean;
  onSelect: () => void;
  onChange: (change: Partial<Story["scenes"][number]>) => void;
  assets: Assets | null;
  tools: React.ReactNode;
};

function SceneRow({ scene, index, background, selected, onSelect, onChange, assets, tools }: RowProps) {
  const strong = new Set(scene.emphasis.map(plainWord));
  const words = scene.text.split(/\s+/).filter((w) => plainWord(w));
  const toggle = (w: string) => {
    const word = plainWord(w);
    onChange({ emphasis: strong.has(word) ? scene.emphasis.filter((x) => plainWord(x) !== word) : [...scene.emphasis, word] });
  };
  return (
    <div className={`scene${selected ? " selected" : ""}`} onFocus={onSelect}>
      <div className="strip" style={{ background: strip(background) }} />
      <div className="scene-body">
        <Textarea aria-label={`Scene ${index + 1}`} placeholder="What happens next?" variant="unstyled" autosize minRows={1} value={scene.text} onChange={(e) => onChange({ text: e.currentTarget.value })} />
        {selected ? (
          <Stack gap="xs" pt={6}>
            {words.length ? (
              <Group gap={5} role="group" aria-label="Words to show in red">
                <Text size="sm" mr={4}>Show in red:</Text>
                {words.map((w, i) => (
                  <UnstyledButton key={i} className="word" aria-pressed={strong.has(plainWord(w))} onClick={() => toggle(w)}>{w}</UnstyledButton>
                ))}
              </Group>
            ) : null}
            <Group gap={4}>
              <Select aria-label="Scene background" size="xs" w={170} placeholder="Same as the story" clearable data={backgrounds(assets, scene.background)} value={scene.background ?? null} onChange={(v) => onChange({ background: v ?? undefined })} />
              {tools}
            </Group>
          </Stack>
        ) : null}
      </div>
    </div>
  );
}

type MakeProps = { opened: boolean; onClose: () => void; story: Story; slug: string; assets: Assets | null; health: Health | null; voiced: boolean; save: () => Promise<void> };

function MakeVideo({ opened, onClose, story, slug, assets, health, voiced, save }: MakeProps) {
  const [draft, setDraft] = useState(false);
  const [music, setMusic] = useState(true);
  const [background, setBackground] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const paid = story.voice.startsWith("elevenlabs:");
  const letters = story.scenes.map((s) => s.text).join(" ").length + (story.recap?.length ?? 0);
  const blocked = voiced ? null
    : paid && health?.elevenlabs === false ? "This story uses an ElevenLabs voice. Add your key to the .env file and restart the studio, or choose a Kokoro voice."
    : !paid && health?.speech === false ? "The Kokoro voice service isn't running yet. It can take a few seconds after the studio starts."
    : null;
  const start = async () => {
    setBusy(true);
    try {
      await save();
      await api.makeVideo(slug, { draft, music, background });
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
        <Switch label="Quick draft" description="Half size, with the areas TikTok covers marked in red." checked={draft} onChange={(e) => setDraft(e.currentTarget.checked)} />
        {story.music ? <Switch label="Include the music" description="Turn off if you'll add a sound in TikTok." checked={music} onChange={(e) => setMusic(e.currentTarget.checked)} /> : null}
        <Select label="Background for this video" placeholder="As set in the story" clearable data={backgrounds(assets)} value={background} onChange={setBackground} description="Try the same story with a different look." />
        {blocked ? <Alert color="yellow">{blocked}</Alert> : null}
        {paid && !voiced && !blocked ? <Text size="sm">Uses about {letters.toLocaleString()} ElevenLabs characters for the voice.</Text> : null}
        <Button onClick={start} loading={busy} disabled={!!blocked}>Make video</Button>
      </Stack>
    </Modal>
  );
}
