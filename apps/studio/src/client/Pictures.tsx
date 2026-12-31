import { ActionIcon, Alert, Button, Collapse, Group, Loader, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconTrash } from "@tabler/icons-react";
import { type Story, usesPictures } from "@vd/core";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAi } from "./AiPicker";
import { api, showError } from "./api";
import type { Pictures } from "../pictures";

const NOTHING: Pictures = { ready: true, drawing: 0, missing: 0, error: null, urls: [] };

/** Which of the story's pictures are drawn, kept up to date while more are on the way. */
export function usePictures(story: Story | null) {
  const [now, setNow] = useState(NOTHING);
  const latest = useRef(story);
  latest.current = story;
  const key =
    story && usesPictures(story)
      ? JSON.stringify([story.background, story.cast, story.scenes.map((s) => [s.background, s.picture])])
      : "";
  const check = useCallback(async () => {
    const asked = latest.current;
    if (!asked || !usesPictures(asked)) return setNow(NOTHING);
    const found = await api.pictures(asked).catch(() => null);
    if (found && asked === latest.current) setNow(found);
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` holds everything that decides the pictures
  useEffect(() => {
    const timer = setTimeout(check, 300);
    return () => clearTimeout(timer);
  }, [key, check]);
  useEffect(() => {
    if (!now.missing) return;
    // A video that is being made draws them too, which only shows once they're there.
    const timer = setInterval(check, now.drawing ? 2000 : 8000);
    return () => clearInterval(timer);
  }, [now.missing, now.drawing, check]);
  const draw = async (wanted: Story) => {
    await api.drawPictures(wanted).catch(showError("Couldn't draw the pictures"));
    await check();
  };
  return { ...now, draw };
}
export type PicturesNow = ReturnType<typeof usePictures>;

type PanelProps = { story: Story; pictures: PicturesNow; onChange: (change: Partial<Story>) => void };
/** Describing and drawing for the whole story, and how its cast looks. */
export function PicturesPanel({ story, pictures, onChange }: PanelProps) {
  const [busy, setBusy] = useState(false);
  const [ai] = useAi();
  const [showCast, setShowCast] = useState(false);
  const latest = useRef(story);
  latest.current = story;
  const cast = story.cast ?? [];
  const described = story.scenes.filter((s) => s.picture).length;
  const describe = async () => {
    setBusy(true);
    const asked = story;
    try {
      const made = await api.describePictures(asked, ai);
      const { scenes } = latest.current;
      if (scenes.length !== asked.scenes.length || scenes.some((s, i) => s.text !== asked.scenes[i]?.text))
        throw new Error("The story changed while its pictures were being described. Try again.");
      const change = { cast: made.cast, scenes: scenes.map((s, i) => ({ ...s, picture: made.scenes[i]?.picture })) };
      onChange(change);
      await pictures.draw({ ...latest.current, ...change });
    } catch (e) {
      showError("Couldn't describe the pictures")(e as Error);
    }
    setBusy(false);
  };
  const again = () =>
    modals.openConfirmModal({
      title: "Describe all the pictures again?",
      children: <Text>This replaces every description, including the ones you changed. The cast keeps its looks.</Text>,
      labels: { confirm: "Describe again", cancel: "Keep these" },
      onConfirm: () => void describe(),
    });
  const setCast = (next: NonNullable<Story["cast"]>) => onChange({ cast: next.length ? next : undefined });
  const change = (i: number, part: { name?: string; look?: string }) =>
    setCast(cast.map((c, n) => (n === i ? { ...c, ...part } : c)));
  return (
    <section aria-label="Pictures">
      <Stack gap="xs">
        <Group justify="space-between">
          <Text size="sm" fw={500}>
            Pictures
          </Text>
          {described ? (
            <Group gap="xs">
              <Button size="compact-sm" variant="subtle" loading={busy} onClick={again}>
                Describe again
              </Button>
              <Button
                size="compact-sm"
                variant="subtle"
                aria-expanded={showCast}
                onClick={() => setShowCast(!showCast)}
              >
                {showCast ? "Hide" : "Show"} how everyone looks
              </Button>
            </Group>
          ) : null}
        </Group>
        {!pictures.ready ? (
          <Alert color="yellow" title="The image model isn't installed">
            Run <code>npm run pictures:setup</code> in the project folder. It downloads about 20 GB, and needs an NVIDIA
            graphics card with 12 GB of memory.
          </Alert>
        ) : null}
        {pictures.error && !pictures.drawing ? <Alert color="red">{pictures.error}</Alert> : null}
        {!described ? (
          <Group>
            <Button size="sm" loading={busy} onClick={() => void describe()}>
              Describe the pictures
            </Button>
            <Text size="sm" c="dimmed" style={{ flex: 1 }}>
              The story writer describes a picture for every moment, and then they are drawn. You can change each one.
            </Text>
          </Group>
        ) : pictures.drawing ? (
          <Group gap="xs" role="status">
            <Loader size="xs" />
            <Text size="sm">
              Drawing. {pictures.missing} {pictures.missing === 1 ? "picture" : "pictures"} to go, at about 7 seconds
              each.
            </Text>
          </Group>
        ) : pictures.missing ? (
          <Group>
            <Button size="sm" disabled={!pictures.ready} onClick={() => void pictures.draw(story)}>
              Draw {pictures.missing} {pictures.missing === 1 ? "picture" : "pictures"}
            </Button>
          </Group>
        ) : (
          <Text size="sm" c="dimmed">
            All {described} pictures are drawn. Select a scene to change its picture.
          </Text>
        )}
        <Collapse expanded={showCast && !!described}>
          <Stack gap={6}>
            <Text size="sm" c="dimmed">
              These words are used in every picture that names them, so changing one means drawing those again.
            </Text>
            {cast.map((c, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a key from the name would lose the focus while typing
              <Group key={i} gap="xs" wrap="nowrap" align="flex-start">
                <TextInput
                  size="xs"
                  w={130}
                  maxLength={40}
                  aria-label="Name"
                  value={c.name}
                  onChange={(e) => change(i, { name: e.currentTarget.value })}
                />
                <Textarea
                  size="xs"
                  autosize
                  maxLength={400}
                  style={{ flex: 1 }}
                  aria-label={`How ${c.name} looks`}
                  value={c.look}
                  onChange={(e) => change(i, { look: e.currentTarget.value })}
                />
                <ActionIcon
                  variant="subtle"
                  color="red"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => setCast(cast.filter((_, n) => n !== i))}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            ))}
            <Button
              size="compact-sm"
              variant="subtle"
              style={{ alignSelf: "flex-start" }}
              onClick={() => setCast([...cast, { name: "New", look: "How they look" }])}
            >
              Add someone
            </Button>
          </Stack>
        </Collapse>
      </Stack>
    </section>
  );
}

type SceneProps = {
  picture: Story["scenes"][number]["picture"];
  url: string | null;
  drawing: boolean;
  first: boolean;
  onChange: (picture: Story["scenes"][number]["picture"]) => void;
  /** Draws it. With a picture, that one instead of the current one. */
  onDraw: (picture: NonNullable<Story["scenes"][number]["picture"]>) => void;
};
/** One scene's picture: what it shows, and another try. */
export function ScenePicture({ picture, url, drawing, first, onChange, onDraw }: SceneProps) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      {url ? (
        <img className="scene-picture" src={url} alt={picture?.shows ?? "The picture of an earlier scene"} />
      ) : null}
      <Stack gap={6} className="scene-picture-text">
        <Textarea
          size="xs"
          label="Picture"
          autosize
          maxLength={800}
          placeholder={first ? "What does it show?" : "Keeps the picture before it. Describe one to change it here."}
          value={picture?.shows ?? ""}
          onChange={(e) => {
            const shows = e.currentTarget.value;
            onChange(shows ? { shows, seed: picture?.seed ?? 1 } : undefined);
          }}
        />
        {picture?.shows.trim() ? (
          <Button
            size="compact-xs"
            variant="light"
            loading={drawing && !url}
            style={{ alignSelf: "flex-start" }}
            onClick={() => onDraw(url ? { ...picture, seed: Math.floor(Math.random() * 1e6) + 1000 } : picture)}
          >
            {url ? "Draw it differently" : "Draw it"}
          </Button>
        ) : null}
      </Stack>
    </Group>
  );
}
