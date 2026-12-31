import { Alert, Button, Checkbox, FileButton, Group, Modal, Stack, Text, UnstyledButton } from "@mantine/core";
import { Thumbnail } from "@remotion/player";
import { ILLUSTRATED } from "@vd/core";
import { ANIMATED_NAMES, FPS, HEIGHT, WIDTH } from "@vd/video";
import { ANIMATED, Background } from "@vd/video/player";
import { useEffect, useState } from "react";
import { api, showError, type Assets } from "./api";

const LOOKS: Record<string, string> = {
  starfield: "Starfield",
  ice: "Ice",
  signal: "Red signal",
  warp: "Warp speed",
  [ILLUSTRATED]: "Illustrated",
};
export const backgroundName = (name: string) => LOOKS[name] ?? name;

type Shared = {
  value: string | null;
  assets: Assets | null;
  reloadAssets: () => Promise<void>;
  /** Text for having no background of its own; leave out where one is required. */
  none?: string;
  /** How many scenes have their own background, which the story's doesn't change. */
  ownScenes?: number;
  onPick: (name: string | null, everyScene: boolean) => void;
};

export function BackgroundPicker({ label, compact, ...props }: Shared & { label?: string; compact?: boolean }) {
  const [opened, setOpened] = useState(false);
  const shown = props.value ? backgroundName(props.value) : props.none;
  return (
    <>
      <div>
        {label ? (
          <Text size="sm" fw={500} lh="22px">
            {label}
          </Text>
        ) : null}
        <Button
          variant="default"
          fullWidth={!compact}
          size={compact ? "xs" : "sm"}
          justify="space-between"
          aria-label={`${label ?? "Scene background"}: ${shown}`}
          onClick={() => setOpened(true)}
        >
          {compact ? `Background: ${shown}` : shown}
        </Button>
      </div>
      <BackgroundModal
        {...props}
        opened={opened}
        onClose={() => setOpened(false)}
        title={label ?? "Scene background"}
      />
    </>
  );
}

type ModalProps = Shared & { opened: boolean; onClose: () => void; title: string; note?: string; noPictures?: boolean };

export function BackgroundModal({
  opened,
  onClose,
  title,
  note,
  value,
  assets,
  reloadAssets,
  none,
  ownScenes = 0,
  onPick,
  noPictures,
}: ModalProps) {
  const [everyScene, setEveryScene] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (opened) setEveryScene(true);
  }, [opened]);

  const pick = (name: string | null) => {
    onPick(name, ownScenes > 0 && everyScene);
    onClose();
  };
  const upload = async (files: File[]) => {
    setBusy(true);
    for (const f of files) await api.upload("clips", f).catch(showError(`Couldn't add ${f.name}`));
    await reloadAssets();
    setBusy(false);
  };
  const missing =
    value && value !== ILLUSTRATED && !ANIMATED[value] && assets && !assets.clips.some((c) => c.name === value);
  return (
    <Modal opened={opened} onClose={onClose} title={title} size="xl">
      <Stack>
        {note ? <Text size="sm">{note}</Text> : null}
        {missing ? <Alert color="red">{value} is no longer in your library. Choose another background.</Alert> : null}
        {ownScenes > 0 ? (
          <Checkbox
            checked={everyScene}
            onChange={(e) => setEveryScene(e.currentTarget.checked)}
            label={`Use it for every scene, replacing the ${ownScenes} ${ownScenes === 1 ? "scene that has its" : "scenes that have their"} own`}
          />
        ) : null}
        <div className="tiles">
          {noPictures ? null : (
            <UnstyledButton
              className="tile"
              aria-pressed={value === ILLUSTRATED}
              onClick={() => pick(ILLUSTRATED)}
              title={assets?.pictures ? undefined : "Needs npm run pictures:setup first"}
            >
              <div className="tile-pictures">A drawn picture for every moment</div>
              <span>Illustrated</span>
            </UnstyledButton>
          )}
          {ANIMATED_NAMES.map((n) => (
            <UnstyledButton key={n} className="tile" aria-pressed={n === value} onClick={() => pick(n)}>
              <Thumbnail
                component={Background}
                inputProps={{ name: n }}
                frameToDisplay={45}
                durationInFrames={90}
                fps={FPS}
                compositionWidth={WIDTH}
                compositionHeight={HEIGHT}
                style={{ width: "100%" }}
              />
              <span>{backgroundName(n)}</span>
            </UnstyledButton>
          ))}
          {assets?.clips.map((c) => (
            <UnstyledButton
              key={c.name}
              className="tile"
              aria-pressed={c.name === value}
              onClick={() => pick(c.name)}
              onMouseEnter={(e) =>
                void e.currentTarget
                  .querySelector("video")
                  ?.play()
                  .catch(() => {})
              }
              onMouseLeave={(e) => e.currentTarget.querySelector("video")?.pause()}
            >
              <video src={c.url} muted loop playsInline preload="metadata" />
              <span>{c.name}</span>
            </UnstyledButton>
          ))}
        </div>
        <Group justify="space-between">
          <FileButton multiple accept="video/mp4,video/webm,video/quicktime" onChange={upload}>
            {(p) => (
              <Button {...p} variant="light" loading={busy}>
                Add your own clips
              </Button>
            )}
          </FileButton>
          {none ? (
            <Button variant="subtle" onClick={() => pick(null)}>
              {none}
            </Button>
          ) : null}
        </Group>
      </Stack>
    </Modal>
  );
}
