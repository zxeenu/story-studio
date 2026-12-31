import {
  ActionIcon,
  Alert,
  Button,
  FileButton,
  Group,
  Menu,
  Modal,
  Stack,
  Text,
  TextInput,
  Title,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconDots } from "@tabler/icons-react";
import { useState } from "react";
import { VoicePresets } from "./Presets";
import { Voiceovers } from "./Voiceovers";
import { api, clock, showError, useLoad, type Asset } from "./api";
import { Loading } from "./Loading";
import { PlayButton, UsedBy, useLongList } from "./Pieces";
import { soundName } from "./SoundPicker";

export function Library() {
  const assets = useLoad(api.assets);
  if (assets.error) return <Alert color="red">{assets.error}</Alert>;
  if (!assets.data) return <Loading page />;
  return (
    <Stack maw={1100} mx="auto" gap={44}>
      <Shelf
        kind="clips"
        title="Background clips"
        button="Add clips"
        accept="video/mp4,video/webm,video/quicktime"
        items={assets.data.clips}
        reload={assets.reload}
        empty="No clips yet. Add MP4, WebM or MOV files to use them behind your stories."
      />
      <Shelf
        kind="music"
        title="Music"
        button="Add music"
        accept="audio/*"
        items={assets.data.music}
        reload={assets.reload}
        empty="No music yet. Add MP3, M4A, WAV or OGG files."
      />
      <Shelf
        kind="sfx"
        title="Sound effects"
        button="Add sounds"
        accept="audio/*"
        items={assets.data.sfx}
        reload={assets.reload}
        empty="No sounds yet. Add MP3, M4A, WAV or OGG files, or run npm run setup for a starter set."
      />
      <VoicePresets />
      <Voiceovers />
    </Stack>
  );
}

type ShelfProps = {
  kind: "clips" | "music" | "sfx";
  title: string;
  button: string;
  accept: string;
  empty: string;
  items: Asset[];
  reload: () => Promise<void>;
};

function Shelf({ kind, title, button, accept, empty, items, reload }: ShelfProps) {
  const [busy, setBusy] = useState(false);
  const list = useLongList(items, {
    size: kind === "clips" ? 12 : 18,
    label: `Search ${title.toLowerCase()}`,
    placeholder: kind === "sfx" ? "Search by name" : "Search by name, story or credit",
    // Stories use the same few sounds, so their titles would bring up nearly all of them.
    text: (a) => (kind === "sfx" ? soundName(a.name) : `${a.name} ${a.usedBy.join(" ")} ${a.credit}`),
  });
  const [crediting, setCrediting] = useState<Asset | null>(null);
  const upload = async (files: File[]) => {
    setBusy(true);
    for (const f of files) await api.upload(kind, f).catch(showError(`Couldn't add ${f.name}`));
    await reload();
    setBusy(false);
  };
  const remove = (a: Asset) =>
    modals.openConfirmModal({
      title: `Delete ${a.name}?`,
      children: (
        <Text>
          {a.usedBy.length
            ? `It's used by ${a.usedBy.join(", ")}. New videos of ${a.usedBy.length === 1 ? "that story" : "those stories"} will fail until you choose something else.`
            : "No story uses it."}
        </Text>
      ),
      labels: { confirm: "Delete file", cancel: "Keep it" },
      confirmProps: { color: "red" },
      onConfirm: () => void api.deleteAsset(kind, a.name).then(reload, showError("Couldn't delete the file")),
    });
  return (
    <section>
      <Group justify="space-between" mb="sm">
        <Title order={2} fz="xl">
          {title}
        </Title>
        <FileButton multiple accept={accept} onChange={upload}>
          {(p) => (
            <Button {...p} variant="default" loading={busy}>
              {button}
            </Button>
          )}
        </FileButton>
      </Group>
      {!items.length ? <Text>{empty}</Text> : null}
      {list.search}
      <div className={`paged ${kind === "clips" ? "clips" : "sounds"}`} ref={list.top}>
        {list.shown.map((a) => {
          const name = kind === "sfx" ? soundName(a.name) : a.name;
          return kind === "clips" ? (
            <div key={a.name}>
              <video className="clip" src={a.url} controls muted preload="metadata" aria-label={name} />
              <Group gap={4} wrap="nowrap" align="flex-start" mt={6}>
                <About asset={a} name={name} />
                <More asset={a} name={name} onCredit={() => setCrediting(a)} onRemove={() => remove(a)} />
              </Group>
            </div>
          ) : (
            <div key={a.name} className="sound">
              <PlayButton src={a.url} name={name} />
              <About asset={a} name={name} />
              <More asset={a} name={name} onCredit={() => setCrediting(a)} onRemove={() => remove(a)} />
            </div>
          );
        })}
      </div>
      {list.pages}
      <Modal opened={!!crediting} onClose={() => setCrediting(null)} title={`Credit for ${crediting?.name ?? ""}`}>
        <TextInput
          data-autofocus
          description="Added to the descriptions of videos that use this file. Only needed when its license asks for it."
          aria-label="Credit line"
          defaultValue={crediting?.credit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            if (!crediting || e.currentTarget.value === crediting.credit) return;
            void api
              .credit(kind, crediting.name, e.currentTarget.value)
              .then(reload, showError("Couldn't save the credit"));
          }}
        />
        <Group justify="flex-end" mt="md">
          <Button onClick={() => setCrediting(null)}>Done</Button>
        </Group>
      </Modal>
    </section>
  );
}

function About({ asset: a, name }: { asset: Asset; name: string }) {
  return (
    <div className="asset-text">
      <Text fw={600} title={a.name} truncate>
        {name}
      </Text>
      <Text size="sm" c="dimmed">
        {clock(a.duration)}, <UsedBy titles={a.usedBy} />
      </Text>
      {a.credit ? (
        <Text size="xs" c="dimmed" lineClamp={2} title={a.credit}>
          {a.credit}
        </Text>
      ) : null}
    </div>
  );
}

type MoreProps = { asset: Asset; name: string; onCredit: () => void; onRemove: () => void };
function More({ asset: a, name, onCredit, onRemove }: MoreProps) {
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <ActionIcon variant="subtle" size={30} aria-label={`More for ${name}`}>
          <IconDots size={18} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item onClick={onCredit}>{a.credit ? "Change the credit" : "Add a credit"}</Menu.Item>
        <Menu.Item component="a" href={a.url} download={a.name}>
          Download
        </Menu.Item>
        <Menu.Item color="red" onClick={onRemove}>
          Delete
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
