import { Alert, Anchor, Badge, Code, Group, SegmentedControl, Spoiler, Stack, Text, Title } from "@mantine/core";
import { useState } from "react";
import type { RequestRow } from "../requests";
import { api, useLoad } from "./api";
import { Loading } from "./Loading";
import { useLongList } from "./Pieces";

const STATES: Record<RequestRow["state"], { name: string; color: string; group: "open" | "done" | "not" }> = {
  waiting: { name: "Waiting", color: "yellow", group: "open" },
  writing: { name: "Writing the story", color: "blue", group: "open" },
  making: { name: "Making the video", color: "blue", group: "open" },
  posting: { name: "Posting", color: "blue", group: "open" },
  done: { name: "Posted", color: "teal", group: "done" },
  failed: { name: "Didn't work", color: "red", group: "not" },
  expired: { name: "Too late to post", color: "gray", group: "not" },
  missed: { name: "Expired", color: "gray", group: "not" },
};
const when = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

/** Everything in the story events database: the stories people asked for in a Telegram chat. */
export function Requests() {
  const { data, error } = useLoad(api.requests, 5000);
  const [show, setShow] = useState("all");
  const rows = useLongList(data?.requests.filter((r) => show === "all" || STATES[r.state].group === show) ?? [], {
    size: 10,
    filter: show,
    label: "Search requests",
    placeholder: "Search by words, person or chat",
    text: (r) => `${r.text} ${r.fromName} ${r.chat ?? ""} ${r.error ?? ""}`,
  });
  if (error && !data)
    return (
      <Alert color="red" maw={800} mx="auto">
        {error}
      </Alert>
    );
  if (!data) return <Loading page />;
  return (
    <Stack maw={800} mx="auto" gap="md">
      <Title order={2} fz="xl">
        Requests
      </Title>
      {!data.on ? (
        <Text>
          People can ask for stories in a Telegram chat. To turn it on, put <Code>STORY_EVENTS_URL</Code> and{" "}
          <Code>STORY_EVENTS_TOKEN</Code> in <Code>.env</Code>, then restart the studio. The README has all the steps.
        </Text>
      ) : (
        <>
          <Text size="sm">
            When someone sends .story in a chat, the studio writes it, makes the video with free voices, and posts it
            back{data.account ? ` as ${data.account}` : ""}. Nobody checks it first. It never goes to your channels by
            itself.
          </Text>
          {data.problem ? <Alert color="yellow">{data.problem}</Alert> : null}
          {data.chaos ? (
            <Text fw={700} c="red.8">
              chaos: on
            </Text>
          ) : null}
          {data.paused ? (
            <Alert color="yellow">
              New requests are paused. Turn them back on in{" "}
              <Anchor inherit href="#/settings">
                Settings
              </Anchor>
              .
            </Alert>
          ) : null}
          {data.requests.length ? (
            <SegmentedControl
              aria-label="Which requests"
              style={{ alignSelf: "start" }}
              value={show}
              onChange={setShow}
              data={[
                { value: "all", label: `All (${data.requests.length})` },
                { value: "open", label: "In progress" },
                { value: "done", label: "Posted" },
                { value: "not", label: "Not posted" },
              ]}
            />
          ) : (
            <Text>Nobody has asked for a story yet.</Text>
          )}
          {rows.search}
          {data.requests.length && !rows.shown.length && !rows.search ? <Text>None right now.</Text> : null}
          <Stack gap="md" ref={rows.top} className="paged">
            {rows.shown.map((r) => (
              <RequestCard key={r.id} request={r} />
            ))}
          </Stack>
          {rows.pages}
        </>
      )}
    </Stack>
  );
}

function RequestCard({ request: r }: { request: RequestRow }) {
  const { name, color, group } = STATES[r.state];
  return (
    <section className="run">
      <Group justify="space-between" gap="xs" mb="xs">
        <Text fw={600}>
          {r.fromName}
          {r.chat ? ` in ${r.chat}` : ""}
        </Text>
        <Badge color={color} variant="light" tt="none" size="lg">
          {name}
        </Badge>
      </Group>
      <Spoiler maxHeight={76} showLabel="Show all of it" hideLabel="Show less">
        <Text className="request-text">
          {r.text ||
            (r.state === "waiting" || r.state === "missed"
              ? "No idea given, so the studio picks one."
              : "The text was removed after 30 days.")}
        </Text>
      </Spoiler>
      {r.error ? (
        <Text size="sm" mt="xs" c={r.state === "failed" ? "red.8" : undefined} className="request-text">
          {r.error}
        </Text>
      ) : null}
      <Group gap="md" mt="sm">
        <Text size="sm">Asked {when(r.at)}</Text>
        {group === "open" ? <Text size="sm">Expires {when(r.staleAt)}</Text> : null}
        {r.sentParts ? <Text size="sm">{r.sentParts === 1 ? "1 part" : `${r.sentParts} parts`} sent</Text> : null}
        {r.storySlug ? (
          <Anchor size="sm" href={`#/stories/${encodeURIComponent(r.storySlug)}`}>
            Open story
          </Anchor>
        ) : null}
      </Group>
    </section>
  );
}
