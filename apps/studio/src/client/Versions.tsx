import { Badge, Button, Group, Modal, Stack, Text } from "@mantine/core";
import type { StoryVersion } from "@vd/db";
import { useState } from "react";
import { AddStories } from "./AddStories";
import { api, showError } from "./api";
import { Loading } from "./Loading";

type Props = {
  slug: string;
  current: number;
  /** Finish saving first, so the list is right and no edit is left behind. */
  before: () => Promise<void>;
  onSwitch: () => Promise<void>;
};

export function Versions({ slug, current, before, onSwitch }: Props) {
  const [opened, setOpened] = useState(false);
  const [versions, setVersions] = useState<StoryVersion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const open = async () => {
    setOpened(true);
    setImporting(false);
    setVersions(null);
    await before().catch(() => {});
    await api.versions(slug).then(setVersions, showError("Couldn't load the versions"));
  };
  const use = async (version: number) => {
    setBusy(true);
    await api.switchVersion(slug, version).then(onSwitch, showError("Couldn't switch versions"));
    setBusy(false);
  };
  return (
    <>
      <Button variant="default" size="md" onClick={open}>
        Version {current}
      </Button>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Versions" size="lg">
        <Stack>
          <Text size="sm">
            Edits go into the current version. Once a video is made from it, or if it came from a file, your next edit
            starts a new one.
          </Text>
          {importing ? (
            <AddStories
              into={slug}
              label="New version as JSON"
              placeholder={`Paste the new story JSON. It becomes version ${Math.max(current, ...(versions ?? []).map((v) => v.version)) + 1} of this story, whatever its slug.`}
              onAdded={([story]) => {
                if (story?.result === "new version") void onSwitch().catch(showError("Couldn't load the new version"));
              }}
            />
          ) : (
            <Button
              variant="light"
              onClick={() => setImporting(true)}
              disabled={!versions}
              style={{ alignSelf: "flex-start" }}
            >
              Import a new version
            </Button>
          )}
          {!versions ? (
            <Loading />
          ) : (
            versions.map((v) => (
              <Group key={v.version} justify="space-between" wrap="nowrap">
                <div>
                  <Text fw={600}>
                    Version {v.version}: {v.title}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {v.origin === "file" ? "From a file" : "Edited in the studio"},{" "}
                    {new Date(v.changedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                    {v.videos ? `, ${v.videos} ${v.videos === 1 ? "video" : "videos"}` : ""}
                  </Text>
                </div>
                {v.version === current ? (
                  <Badge size="lg" tt="none">
                    Current
                  </Badge>
                ) : (
                  <Button size="xs" variant="default" disabled={busy} onClick={() => use(v.version)}>
                    Use this version
                  </Button>
                )}
              </Group>
            ))
          )}
        </Stack>
      </Modal>
    </>
  );
}
