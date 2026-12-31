import {
  Alert,
  Anchor,
  Badge,
  Button,
  Code,
  Group,
  Modal,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
} from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import type { SagaRow, SagaStatus } from "../sagas";
import { api, showError, useLoad } from "./api";
import { Loading } from "./Loading";
import { useLongList } from "./Pieces";

const when = (ms: number) => new Date(ms).toLocaleDateString([], { dateStyle: "medium" });
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const story = (slug: string) => `#/stories/${encodeURIComponent(slug)}`;

/** The stories that chats tell together, one request at a time. */
export function Sagas() {
  const { data, error, reload } = useLoad(api.sagas, 5000);
  const settings = useLoad(api.settings, 5000);
  const [chat, setChat] = useState<string | null>(null);
  const [form, setForm] = useState<"new" | SagaRow | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = useLongList(data?.sagas.filter((s) => !chat || String(s.chatId) === chat) ?? [], {
    size: 6,
    filter: chat ?? "",
    label: "Search sagas",
    placeholder: "Search by name, line or person",
    text: (s) => `${s.name} ${s.chat} ${s.context} ${s.prompts.map((p) => `${p.text} ${p.fromName}`).join(" ")}`,
  });
  if (error && !data)
    return (
      <Alert color="red" maw={800} mx="auto">
        {error}
      </Alert>
    );
  if (!data || !settings.data) return <Loading page />;
  const { telegram } = settings.data;
  const switchMode = async (sagas: boolean) => {
    setBusy(true);
    await api.saveSettings({ telegram: { ...telegram, sagas } }).catch(showError("Couldn't save the setting"));
    await settings.reload();
    setBusy(false);
  };
  return (
    <Stack maw={800} mx="auto" gap="md">
      <Group justify="space-between">
        <Title order={2} fz="xl">
          Sagas
        </Title>
        {data.chats.length ? <Button onClick={() => setForm("new")}>New saga</Button> : null}
      </Group>
      {data.on ? (
        <section className="run">
          <Switch
            size="md"
            label="Saga mode"
            description="While it's on, every .story in a chat adds an episode to the saga that is open there. A chat without one starts its own. While it's off, each .story is a story of its own, and the sagas wait."
            checked={telegram.sagas}
            disabled={busy}
            onChange={(e) => switchMode(e.currentTarget.checked)}
          />
        </section>
      ) : (
        <Text>
          Sagas are told in a Telegram chat. To turn requests on, put <Code>STORY_EVENTS_URL</Code> and{" "}
          <Code>STORY_EVENTS_TOKEN</Code> in <Code>.env</Code>, then restart the studio.
        </Text>
      )}
      {data.on && !data.sagas.length ? (
        <Text>
          {data.chats.length
            ? "There are none yet. Turn on saga mode and the next .story starts one, or start one here with a world of its own."
            : "There are none yet. Turn on saga mode, and the first .story in a chat starts one."}
        </Text>
      ) : null}
      {data.chats.length > 1 && data.sagas.length ? (
        <Select
          label="Chat"
          placeholder="All chats"
          clearable
          maw={320}
          data={data.chats.map((c) => ({ value: String(c.id), label: c.title }))}
          value={chat}
          onChange={setChat}
        />
      ) : null}
      {rows.search}
      <Stack gap="md" ref={rows.top} className="paged">
        {rows.shown.map((s) => (
          <SagaCard key={s.id} saga={s} reload={reload} onEdit={() => setForm(s)} />
        ))}
      </Stack>
      {rows.pages}
      <Modal
        opened={!!form}
        onClose={() => setForm(null)}
        title={form === "new" ? "New saga" : "Name and context"}
        size="lg"
      >
        {form ? (
          <SagaForm
            saga={form === "new" ? null : form}
            chats={data.chats}
            onDone={() => {
              setForm(null);
              void reload();
            }}
          />
        ) : null}
      </Modal>
    </Stack>
  );
}

const SHOWN = 4;
type CardProps = { saga: SagaRow; reload: () => Promise<void>; onEdit: () => void };
function SagaCard({ saga: s, reload, onEdit }: CardProps) {
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<"saga" | SagaRow["prompts"][number] | null>(null);
  const act = async (work: Promise<unknown>, problem: string) => {
    setBusy(true);
    await work.catch(showError(problem));
    await reload();
    setBusy(false);
  };
  const remix = () =>
    act(
      api.remixSaga(s.id).then(() =>
        notifications.show({
          title: "The remix is being written",
          message: "It turns up on the Prompt page, where you can keep it or throw it away.",
        }),
      ),
      "Couldn't start the remix",
    );
  const hidden = all ? 0 : Math.max(0, s.prompts.length - SHOWN);
  return (
    <section className="run" aria-label={s.name}>
      <Group justify="space-between" gap="xs" wrap="nowrap" align="start">
        <div className="saga-name">
          <Title order={3} fz="lg">
            {s.name}
          </Title>
          <Text size="sm">
            {s.chat}, {count(s.prompts.length, "episode")}, {s.prompts.length ? "last one" : "started"} {when(s.at)}
          </Text>
        </div>
        {s.open ? (
          <Badge color="teal" variant="light" tt="none" size="lg" style={{ flex: "none" }}>
            Open
          </Badge>
        ) : null}
      </Group>
      {s.context ? (
        <Text size="sm" mt="sm" className="request-text saga-context">
          {s.context}
        </Text>
      ) : null}
      {hidden ? (
        <Button variant="subtle" size="compact-sm" mt="sm" onClick={() => setAll(true)}>
          Show {hidden} earlier
        </Button>
      ) : null}
      {s.prompts.length ? (
        <ol className="saga-lines" start={hidden + 1}>
          {s.prompts.slice(hidden).map((p) => (
            <li key={p.id}>
              <Text className="request-text" lineClamp={4}>
                {p.text}
              </Text>
              <Group gap="md">
                <Text size="sm">{p.fromName}</Text>
                {p.storySlug ? (
                  <Anchor size="sm" href={story(p.storySlug)}>
                    Open story
                  </Anchor>
                ) : null}
                <Button variant="subtle" color="red" size="compact-sm" disabled={busy} onClick={() => setRemoving(p)}>
                  Take out
                </Button>
              </Group>
            </li>
          ))}
        </ol>
      ) : (
        <Text size="sm" mt="sm">
          No episodes yet. {s.open ? "The next .story in this chat is the first." : ""}
        </Text>
      )}
      {s.remixes.length ? (
        <Text size="sm" mt="sm">
          Remixes:{" "}
          {s.remixes.map((r, i) => (
            <span key={r.slug}>
              {i ? ", " : ""}
              <Anchor inherit href={story(r.slug)}>
                for {r.fromName}
              </Anchor>
            </span>
          ))}
        </Text>
      ) : null}
      <Group gap="sm" mt="md">
        {s.open ? null : (
          <Button size="sm" disabled={busy} onClick={() => act(api.openSaga(s.id), "Couldn't open it")}>
            Go on with this one
          </Button>
        )}
        <Button size="sm" variant="light" disabled={busy || !s.canRemix} onClick={remix}>
          Remix
        </Button>
        <Button size="sm" variant="default" onClick={onEdit}>
          Name and context
        </Button>
        <Button size="sm" variant="subtle" color="red" onClick={() => setRemoving("saga")}>
          Delete
        </Button>
      </Group>
      <Modal
        opened={!!removing}
        onClose={() => setRemoving(null)}
        title={removing === "saga" ? `Delete ${s.name}?` : "Take this line out?"}
      >
        <Text size="sm" mb="md">
          {removing === "saga"
            ? `Its ${count(s.prompts.length, "line")} and its context are gone for good. The stories and videos stay.`
            : "Later episodes won't know that it happened. Its story and video stay."}
        </Text>
        <Group justify="flex-end" gap="sm">
          <Button variant="default" onClick={() => setRemoving(null)}>
            Cancel
          </Button>
          <Button
            color="red"
            onClick={() => {
              const what = removing;
              setRemoving(null);
              if (what)
                void act(
                  what === "saga" ? api.deleteSaga(s.id) : api.removeSagaPrompt(s.id, what.id),
                  "Couldn't remove it",
                );
            }}
          >
            {removing === "saga" ? "Delete the saga" : "Take it out"}
          </Button>
        </Group>
      </Modal>
    </section>
  );
}

type FormProps = { saga: SagaRow | null; chats: SagaStatus["chats"]; onDone: () => void };
function SagaForm({ saga, chats, onDone }: FormProps) {
  const [chat, setChat] = useState<string | null>(chats.length === 1 ? String(chats[0]!.id) : null);
  const [name, setName] = useState(saga?.name ?? "");
  const [context, setContext] = useState(saga?.context ?? "");
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    await (saga ? api.changeSaga(saga.id, name, context) : api.newSaga(Number(chat), name, context)).then(
      onDone,
      showError("Couldn't save it"),
    );
    setBusy(false);
  };
  return (
    <form onSubmit={save}>
      <Stack gap="md">
        {saga ? null : (
          <Select
            label="Chat"
            description="It's opened there right away, and the one that is open now waits."
            data={chats.map((c) => ({ value: String(c.id), label: c.title }))}
            value={chat}
            onChange={setChat}
            allowDeselect={false}
          />
        )}
        <TextInput label="Name" maxLength={60} value={name} onChange={(e) => setName(e.currentTarget.value)} />
        <Textarea
          label="Context"
          description="What is true from the start: people, places, running jokes, a whole backstory. You can leave it empty."
          autosize
          minRows={5}
          maxRows={14}
          maxLength={2000}
          value={context}
          onChange={(e) => setContext(e.currentTarget.value)}
        />
        <Button type="submit" loading={busy} disabled={!name.trim() || !(saga || chat)} style={{ alignSelf: "start" }}>
          {saga ? "Save" : "Start the saga"}
        </Button>
      </Stack>
    </form>
  );
}
