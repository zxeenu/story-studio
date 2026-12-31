import { Alert, Button, Code, Group, Progress, SegmentedControl, Stack, Text, Title } from "@mantine/core";
import { IconPencil } from "@tabler/icons-react";
import { AIS, countWords, partWords, type Story, wordsPerPart } from "@vd/core";
import { useState } from "react";
import type { Draft } from "../drafts";
import { AiPicker, hasKey, useAi } from "./AiPicker";
import { api, clock, showError, type Drafts } from "./api";

/** Who writes, and the button to start. */
export function WriteForMe({
  data,
  idea,
  series,
  style,
  reload,
}: {
  data: Drafts;
  idea: string;
  series: string | null;
  style: string;
  reload: () => void;
}) {
  const [count, setCount] = useState("1");
  const [busy, setBusy] = useState(false);
  const [ai, setAi] = useAi();
  const start = async () => {
    setBusy(true);
    await api.startDrafts(idea, series, style, Number(count), ai).then(reload, showError("Couldn't start writing"));
    setBusy(false);
  };
  // The others can start without the writer on this computer, which is then only missed when they can't be used.
  const ready = data.writer === "ready" || hasKey(ai, data);
  return (
    <Stack gap="sm">
      <AiPicker value={ai} data={data} onChange={setAi} />
      {ready ? (
        <Group gap="sm">
          <Button onClick={start} loading={busy} leftSection={<IconPencil size={16} />}>
            Write it for me
          </Button>
          <SegmentedControl
            aria-label="How many drafts"
            value={count}
            onChange={setCount}
            data={[
              { value: "1", label: "1 draft" },
              { value: "2", label: "2" },
              { value: "3", label: "3" },
            ]}
          />
        </Group>
      ) : (
        <WriterHelp state={data.writer} />
      )}
    </Stack>
  );
}

/** How to get the story writer on this computer going. */
function WriterHelp({ state }: { state: Drafts["writer"] }) {
  if (state === "off")
    return (
      <Text size="sm">
        Want stories written here, for free? Put <Code>STORY_WRITER=on</Code> in <Code>.env</Code>, stop the studio, run{" "}
        <Code>npm run setup</Code>, and start it again. It downloads about 20 GB.
      </Text>
    );
  if (state === "missing")
    return (
      <Alert color="yellow">
        The story writer is on but isn't downloaded yet. Stop the studio, run <Code>npm run setup</Code>, and start it
        again.
      </Alert>
    );
  if (state === "starting")
    return <Alert color="blue">The story writer is starting. If this stays, restart the studio.</Alert>;
  return null;
}

export function DraftList({ drafts, reload }: { drafts: Draft[]; reload: () => void }) {
  if (!drafts.length) return null;
  return (
    <section aria-label="Drafts" className="drafts">
      {drafts.map((d) => (
        <DraftCard key={d.id} draft={d} reload={reload} />
      ))}
    </section>
  );
}

function DraftText({ story }: { story: Story }) {
  let part = 1;
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keyboard has to reach it
    <section className="draft-text" tabIndex={0} aria-label={`Text of ${story.title}`}>
      {story.scenes.map((s, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the scenes of a draft stay in their place
        <div key={i}>
          <p>
            {s.character ? <strong>{s.character}: </strong> : null}
            {s.text}
          </p>
          {s.breakAfter ? (
            <Text size="sm" fw={600} className="draft-break">
              Part {++part}
            </Text>
          ) : null}
        </div>
      ))}
    </section>
  );
}

function DraftCard({ draft, reload }: { draft: Draft; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const { story, state } = draft;
  const drop = () => api.dropDraft(draft.id).then(reload, showError("Couldn't discard the draft"));
  const keep = async () => {
    setBusy(true);
    await api.keepDraft(draft.id).then(({ slug }) => {
      location.hash = `/stories/${encodeURIComponent(slug)}`;
    }, showError("Couldn't keep the draft"));
    setBusy(false);
  };
  if (state !== "ready" || !story)
    return (
      <Stack gap="sm" className="draft">
        {state === "failed" ? (
          <Alert color="red" title="This draft didn't work">
            {draft.error}
          </Alert>
        ) : (
          <div>
            {story ? (
              <Title order={3} fz="lg" mb={4}>
                {story.title}
              </Title>
            ) : null}
            <Group justify="space-between" gap="sm" mb={6}>
              <Text role="status">{draft.step}</Text>
              {state === "writing" ? (
                <Text size="sm" className="draft-percent">
                  {Math.round(draft.progress * 100)}%
                </Text>
              ) : null}
            </Group>
            <Progress value={draft.progress * 100} color="night" transitionDuration={900} aria-label="Progress" />
          </div>
        )}
        {story && state !== "failed" ? (
          <DraftText story={story} />
        ) : (
          <Text size="sm" lineClamp={3}>
            {draft.remixOf ? `A remix of “${draft.remixOf.title}”. ` : ""}
            {draft.series ? `Next episode of “${draft.series}”. ` : ""}
            {draft.idea}
          </Text>
        )}
        <Button variant="default" size="xs" onClick={drop} style={{ alignSelf: "start" }}>
          {state === "failed" ? "Dismiss" : "Stop"}
        </Button>
      </Stack>
    );
  const words = story.scenes.reduce((n, s) => n + countWords(s.text), 0);
  const parts = wordsPerPart(story);
  return (
    <Stack gap="sm" className="draft">
      <div>
        <Title order={3} fz="lg">
          {story.title}
        </Title>
        <Text size="sm">
          {parts.length === 1 ? "One part" : `${parts.length} parts`}, {parts.join(" and ")} words, about{" "}
          {clock((words * 75) / partWords(story.voice, story.speed)[0])}. Written by{" "}
          {draft.by === "local" ? "this computer" : AIS[draft.by].name}
        </Text>
        {draft.remixOf ? <Text size="sm">A remix of “{draft.remixOf.title}”</Text> : null}
      </div>
      {draft.note ? <Alert color="yellow">{draft.note}</Alert> : null}
      {draft.problems.length ? (
        <Alert color="yellow" title="Check these">
          {draft.problems.map((p) => (
            <Text key={p} size="sm">
              {p}
            </Text>
          ))}
        </Alert>
      ) : null}
      <DraftText story={story} />
      <Group gap="sm">
        <Button onClick={keep} loading={busy}>
          {draft.remixOf ? "Keep it as the next version" : "Keep it"}
        </Button>
        <Button variant="default" onClick={drop} disabled={busy}>
          Discard
        </Button>
      </Group>
    </Stack>
  );
}
