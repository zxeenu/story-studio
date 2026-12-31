import { Alert, Button, FileButton, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { useState } from "react";
import { Voiceovers } from "./Voiceovers";
import { api, clock, showError, useLoad, type Asset } from "./api";
import { Loading } from "./Loading";

export function Library() {
  const assets = useLoad(api.assets);
  if (assets.error) return <Alert color="red">{assets.error}</Alert>;
  if (!assets.data) return <Loading page />;
  return (
    <Stack maw={900} mx="auto" gap={44}>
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
            <Button {...p} loading={busy}>
              {button}
            </Button>
          )}
        </FileButton>
      </Group>
      {!items.length ? <Text>{empty}</Text> : null}
      <Stack gap="sm">
        {items.map((a) => (
          <Group key={a.name} className="run" align="center" gap="lg">
            {kind === "clips" ? <video src={a.url} controls muted preload="metadata" style={{ width: 90 }} /> : null}
            <Stack gap={6} style={{ flex: 1, minWidth: 220 }}>
              <Text fw={600} style={{ overflowWrap: "anywhere" }}>
                {a.name}
              </Text>
              <Text size="sm" c="dimmed">
                {clock(a.duration)}, {(a.size / 1e6).toFixed(1)} MB
                {a.usedBy.length ? `, used by ${a.usedBy.join(", ")}` : ""}
              </Text>
              {kind !== "clips" ? (
                <audio src={a.url} controls preload="none" style={{ width: "100%", height: 36 }} />
              ) : null}
              <TextInput
                size="xs"
                aria-label={`Credit for ${a.name}`}
                placeholder="Credit line to add to video descriptions, if the license needs one"
                defaultValue={a.credit}
                onBlur={(e) => {
                  if (e.currentTarget.value !== a.credit)
                    void api
                      .credit(kind, a.name, e.currentTarget.value)
                      .then(reload, showError("Couldn't save the credit"));
                }}
              />
            </Stack>
            <Button size="xs" variant="subtle" color="red" onClick={() => remove(a)}>
              Delete
            </Button>
          </Group>
        ))}
      </Stack>
    </section>
  );
}
