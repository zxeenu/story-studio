import { Alert, Button, Group, Stack, Text, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import type { Backup } from "@vd/db/backups";
import { useState } from "react";
import { api, showError, useLoad } from "./api";

const REASON: Record<Backup["reason"], string> = {
  daily: "Daily",
  manual: "Made by you",
  "before-fresh": "Before starting fresh",
  "before-restore": "Before restoring",
};
const when = (at: number) => new Date(at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export function Backups() {
  const list = useLoad(api.backups, 60_000);
  const [busy, setBusy] = useState(false);
  const act = async (title: string, work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    await work().then(() => notifications.show({ message: done }), showError(title));
    await list.reload();
    setBusy(false);
  };
  const restore = (b: Backup) =>
    modals.openConfirmModal({
      title: `Go back to ${when(b.at)}?`,
      children: (
        <Text>
          This replaces all stories, settings, approvals and posted links with the ones from then. What you have now is
          backed up first, so you can come back to it.
        </Text>
      ),
      labels: { confirm: "Restore backup", cancel: "Keep things as they are" },
      confirmProps: { color: "red" },
      // Everything on screen may have changed, so load the page again.
      onConfirm: () =>
        void act(
          "Couldn't restore the backup",
          () =>
            api.restore(b.name).then(() => {
              setTimeout(() => location.reload(), 1200);
            }),
          "Restored. Reloading",
        ),
    });
  return (
    <section className="run">
      <Group justify="space-between" mb="xs">
        <Title order={3} fz="lg">
          Backups
        </Title>
        {list.data ? (
          <Button size="xs" loading={busy} onClick={() => act("Couldn't make a backup", api.backUp, "Backup saved")}>
            Back up now
          </Button>
        ) : null}
      </Group>
      {list.error ? <Alert color="red">{list.error}</Alert> : null}
      {list.data?.problem ? (
        <Alert color="red" mb="sm" title="The daily backup failed">
          {list.data.problem}
        </Alert>
      ) : null}
      {list.data ? (
        <Stack gap="sm">
          <Text size="sm" style={{ overflowWrap: "anywhere" }}>
            The database is backed up once a day while the studio is on, to {list.data.folder}. The last 7 days are
            kept. Clips, music, voiceovers and finished videos are not included.
          </Text>
          {list.data.backups.map((b) => (
            <Group key={b.name} justify="space-between">
              <div>
                <Text fw={600}>{when(b.at)}</Text>
                <Text size="sm" c="dimmed">
                  {REASON[b.reason]}, {Math.ceil(b.size / 1024)} KB
                </Text>
              </div>
              <Button size="xs" variant="default" disabled={busy} onClick={() => restore(b)}>
                Restore
              </Button>
            </Group>
          ))}
        </Stack>
      ) : null}
    </section>
  );
}
