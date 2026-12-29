import { Alert, Badge, Button, CopyButton, Group, Loader, Progress, Stack, Text, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import type { JobStatus, RunStatus } from "@vd/pipeline";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { api, clock, showError, useLoad } from "./api";
import { BackgroundModal, backgroundName } from "./BackgroundPicker";

const LABEL: Record<RunStatus["state"], [string, string]> = {
  queued: ["Waiting", "gray"], working: ["Being made", "yellow"], failed: ["Needs attention", "red"], ready: ["Ready", "teal"],
};
const STEP: Record<string, string> = { "speak-story": "Story voice", "speak-recap": "Recap voice", plan: "Timing and parts", finish: "Save files" };
const stepName = (n: string) => STEP[n] ?? n.replace(/^render-/, "Part ");
function stepState(j: JobStatus) {
  if (j.state === "completed") return "Done";
  if (j.state === "failed") return "Failed";
  if (j.state === "active") return j.name.startsWith("render") ? `${j.progress}%` : "Working";
  if (j.state === "delayed") return `Trying again soon (attempt ${j.attempts + 1} of ${j.maxAttempts})`;
  return "Waiting";
}
const percent = (jobs: JobStatus[]) => {
  const work = (j: JobStatus) => (j.name.startsWith("render") ? 10 : 1);
  const total = jobs.reduce((n, j) => n + work(j), 0) + (jobs.some((j) => j.name.startsWith("render")) ? 0 : 20);
  return (100 * jobs.reduce((n, j) => n + work(j) * (j.state === "completed" ? 1 : j.state === "active" ? j.progress / 100 : 0), 0)) / total;
};

export function Videos({ runs }: { runs: ReturnType<typeof useLoad<RunStatus[]>> }) {
  const assets = useLoad(api.assets);
  const [changing, setChanging] = useState<RunStatus | null>(null);
  if (runs.error && !runs.data) return <Alert color="red" maw={900} mx="auto">{runs.error}</Alert>;
  if (!runs.data) return <Loader />;
  if (!runs.data.length) return <Text ta="center" mt="xl">No videos yet. Open a story and press Make video.</Text>;
  const act = (title: string, work: () => Promise<unknown>) => work().then(runs.reload, showError(title));
  const remove = (r: RunStatus) =>
    modals.openConfirmModal({
      title: r.state === "ready" ? `Delete the videos of “${r.title}”?` : `Cancel “${r.title}”?`,
      children: <Text>{r.state === "ready" ? "This deletes the finished files. The story stays." : "This removes it from the queue. The story stays."}</Text>,
      labels: { confirm: r.state === "ready" ? "Delete videos" : "Cancel video", cancel: "Keep it" },
      confirmProps: { color: "red" },
      onConfirm: () => void act("Couldn't remove it", () => api.removeRun(r.runId)),
    });
  return (
    <Stack maw={900} mx="auto" gap="md">
      {runs.data.map((r) => {
        const [label, color] = LABEL[r.state];
        const base = `/media/ready/${encodeURIComponent(r.runId)}`;
        const errors = r.jobs.filter((j) => j.error && j.state !== "completed");
        return (
          <section key={r.runId} className="run">
            <Group justify="space-between" align="flex-start" wrap="nowrap">
              <div>
                <Title order={3} fz="lg">{r.title}</Title>
                <Text size="sm" c="dimmed">{new Date(r.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}{r.version ? `, version ${r.version}` : ""}{r.draft ? ", quick draft" : ""}{r.background ? `, ${backgroundName(r.background)} background` : ""}</Text>
              </div>
              <Group gap="xs" wrap="nowrap">
                <Badge color={color} variant="light" tt="none" size="lg">{label}</Badge>
                {r.state === "failed" ? <Button size="xs" onClick={() => act("Couldn't try again", () => api.retry(r.runId))}>Try again</Button> : null}
                {r.state === "ready" ? <Button size="xs" variant="default" onClick={() => { void assets.reload(); setChanging(r); }}>Change background</Button> : null}
                <Button size="xs" variant="subtle" color="red" onClick={() => remove(r)}>{r.state === "ready" ? "Delete" : "Cancel"}</Button>
              </Group>
            </Group>
            {r.state !== "ready" ? (
              <Stack gap="xs" mt="md">
                <Progress value={percent(r.jobs)} color={r.state === "failed" ? "red" : "night"} aria-label="Progress" />
                <Group gap="lg">{r.jobs.map((j) => <Text key={j.name} size="sm" c={j.state === "failed" ? "red.8" : undefined}>{stepName(j.name)}: {stepState(j)}</Text>)}</Group>
                {r.problem ? <Alert color="red">{r.problem}</Alert> : null}
                {errors.map((j) => <Alert key={j.name} color={j.state === "failed" ? "red" : "yellow"} title={stepName(j.name)}>{j.error}</Alert>)}
              </Stack>
            ) : (
              <Group align="flex-start" gap="lg" mt="md">
                {r.parts.map((p, i) => (
                  <Stack key={p.file} gap={6} w={180}>
                    <video controls preload="metadata" src={`${base}/${p.file}`} />
                    <Text size="sm" fw={600}>Part {i + 1}{p.duration ? `, ${clock(p.duration)}` : ""}</Text>
                    <Button component="a" size="xs" variant="light" href={`${base}/${p.file}`} download={`${r.title} part ${i + 1}.mp4`}>Download</Button>
                    <CopyButton value={p.description.trim()}>
                      {({ copied, copy }) => <Button size="xs" variant="default" onClick={copy}>{copied ? "Copied" : "Copy description"}</Button>}
                    </CopyButton>
                  </Stack>
                ))}
              </Group>
            )}
          </section>
        );
      })}
      <BackgroundModal
        opened={!!changing}
        onClose={() => setChanging(null)}
        title={`New background for “${changing?.title ?? ""}”`}
        note="This makes a new video with the same words and voice, and the background you pick behind every scene. The current one stays."
        value={changing?.background ?? null}
        assets={assets.data}
        reloadAssets={assets.reload}
        onPick={(background) => {
          if (!changing || !background) return;
          void act("Couldn't change the background", async () => {
            await api.remake(changing.runId, background);
            notifications.show({ title: "Video added to the queue", message: `${changing.title}, ${backgroundName(background)} background` });
          });
        }}
      />
    </Stack>
  );
}
