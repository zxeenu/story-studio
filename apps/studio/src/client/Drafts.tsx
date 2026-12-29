import { Alert, Button, Code, Group, Loader, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { countWords, partWords, wordsPerPart } from "@vd/core";
import { useState } from "react";
import type { Draft } from "../drafts";
import { api, clock, showError, type Drafts } from "./api";

/** The button that has stories written on this computer, or how to get it. */
export function WriteForMe({ data, idea, series, reload }: { data: Drafts; idea: string; series: string | null; reload: () => void }) {
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  if (data.writer === "off") return <Text size="sm">Want stories written here, for free? Put <Code>STORY_WRITER=on</Code> in <Code>.env</Code>, stop the studio, run <Code>npm run setup</Code>, and start it again. It downloads about 20 GB.</Text>;
  if (data.writer === "missing") return <Alert color="yellow">The story writer is on but isn't downloaded yet. Stop the studio, run <Code>npm run setup</Code>, and start it again.</Alert>;
  if (data.writer === "starting") return <Alert color="blue">The story writer is starting. If this stays, restart the studio.</Alert>;
  const start = async () => {
    setBusy(true);
    await api.startDrafts(idea, series, Number(count)).then(reload, showError("Couldn't start writing"));
    setBusy(false);
  };
  return (
    <Group gap="sm">
      <Button onClick={start} loading={busy} leftSection={<IconPencil size={16} />}>Write it for me</Button>
      <SegmentedControl aria-label="How many drafts" value={count} onChange={setCount} data={[{ value: "1", label: "1 draft" }, { value: "2", label: "2" }, { value: "3", label: "3" }]} />
    </Group>
  );
}

const DOING = { waiting: "Waiting for its turn", writing: "Writing", fixing: "Improving it" };

export function DraftList({ drafts, reload }: { drafts: Draft[]; reload: () => void }) {
  if (!drafts.length) return null;
  return (
    <section aria-label="Drafts" className="drafts">
      {drafts.map((d) => <DraftCard key={d.id} draft={d} reload={reload} />)}
    </section>
  );
}

function DraftCard({ draft, reload }: { draft: Draft; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const { story, state } = draft;
  const drop = () => api.dropDraft(draft.id).then(reload, showError("Couldn't discard the draft"));
  const keep = async () => {
    setBusy(true);
    await api.keepDraft(draft.id).then(({ slug }) => { location.hash = `/stories/${encodeURIComponent(slug)}`; }, showError("Couldn't keep the draft"));
    setBusy(false);
  };
  if (state !== "ready" || !story) return (
    <Stack gap="sm" className="draft">
      {state === "failed" ? <Alert color="red" title="This draft didn't work">{draft.error}</Alert> : (
        <Group gap="sm" role="status"><Loader size="sm" /><Text>{DOING[state as keyof typeof DOING]}{draft.written && state !== "waiting" ? `, ${draft.written.toLocaleString()} words so far` : ""}</Text></Group>
      )}
      <Text size="sm" lineClamp={3}>{draft.series ? `Next episode of “${draft.series}”. ` : ""}{draft.idea}</Text>
      <Button variant="default" size="xs" onClick={drop} style={{ alignSelf: "start" }}>{state === "failed" ? "Dismiss" : "Stop"}</Button>
    </Stack>
  );
  const words = story.scenes.reduce((n, s) => n + countWords(s.text), 0);
  const parts = wordsPerPart(story);
  let part = 1;
  return (
    <Stack gap="sm" className="draft">
      <div>
        <Title order={3} fz="lg">{story.title}</Title>
        <Text size="sm">{parts.length === 1 ? "One part" : `${parts.length} parts`}, {parts.join(" and ")} words, about {clock((words * 75) / partWords(story.voice, story.speed)[0])}</Text>
      </div>
      {draft.problems.length ? <Alert color="yellow" title="Check these">{draft.problems.map((p) => <Text key={p} size="sm">{p}</Text>)}</Alert> : null}
      <div className="draft-text" tabIndex={0} role="region" aria-label={`Text of ${story.title}`}>
        {story.scenes.map((s, i) => (
          <div key={i}>
            <p>{s.character ? <strong>{s.character}: </strong> : null}{s.text}</p>
            {s.breakAfter ? <Text size="sm" fw={600} className="draft-break">Part {++part}</Text> : null}
          </div>
        ))}
      </div>
      <Group gap="sm">
        <Button onClick={keep} loading={busy}>Keep it</Button>
        <Button variant="default" onClick={drop} disabled={busy}>Discard</Button>
      </Group>
    </Stack>
  );
}
