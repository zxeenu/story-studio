import { json, jsonParseLinter } from "@codemirror/lang-json";
import { linter, lintGutter } from "@codemirror/lint";
import { Alert, Button, Group, Modal, Stack, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import CodeMirror, { EditorView } from "@uiw/react-codemirror";
import { storyJsonSchema, type Story } from "@vd/core";
import { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import { Loading } from "./Loading";

const EXTENSIONS = [json(), linter(jsonParseLinter()), lintGutter(), EditorView.lineWrapping];
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The story in the text, or what is wrong with it. */
function check(text: string): { story: Story; problems: null } | { story: null; problems: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (e) {
    return { story: null, problems: [`This isn't valid JSON yet. ${(e as Error).message}`] };
  }
  // Pasted stories often have a slug. This one keeps its own.
  if (typeof value === "object" && value !== null && "slug" in value) delete value.slug;
  const parsed = storyJsonSchema.safeParse(value);
  if (parsed.success) return { story: parsed.data, problems: null };
  // People count scenes from 1.
  const where = (path: PropertyKey[]) => path.map((p) => (typeof p === "number" ? `#${p + 1}` : String(p))).join(" ");
  return {
    story: null,
    problems: parsed.error.issues.map((i) => (i.path.length ? `${where(i.path)}: ${i.message}` : i.message)),
  };
}

type Props = {
  slug: string;
  /** Finish saving the normal editor first, so nothing typed there is missed. */
  before: () => Promise<void>;
  onClose: () => void;
  onSaved: () => Promise<void>;
};

export default function JsonEditor({ slug, before, onClose, onSaved }: Props) {
  const [opened, setOpened] = useState<{ version: number; story: Story } | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: loads once, when it opens; loading again would lose what was typed
  useEffect(() => {
    void before()
      .catch(() => {})
      .then(() => api.story(slug))
      .then((loaded) => {
        setText(JSON.stringify(loaded.story, null, 2));
        setOpened(loaded);
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  const { story, problems } = useMemo(() => check(text), [text]);
  const changed = !!opened && !same(story, opened.story);
  const save = async () => {
    if (!opened || !story) return;
    setBusy(true);
    setError(null);
    try {
      const { version } = await api.postVersion(slug, story, opened.version);
      notifications.show({ message: `Saved as version ${version}` });
      onClose();
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const close = () => {
    if (!changed) return onClose();
    modals.openConfirmModal({
      title: "Close without saving?",
      children: <Text>Your changes to the JSON will be lost.</Text>,
      labels: { confirm: "Discard changes", cancel: "Keep editing" },
      confirmProps: { color: "red" },
      onConfirm: onClose,
    });
  };
  return (
    <Modal opened onClose={close} closeOnClickOutside={false} title="Edit as JSON" size={900}>
      <Stack gap="sm">
        <Text size="sm">Every save here becomes a new version. The current one stays as it is.</Text>
        {opened ? (
          <div className="json-editor">
            <CodeMirror
              value={text}
              onChange={setText}
              extensions={EXTENSIONS}
              height="min(560px, 55vh)"
              aria-label="Story JSON"
              autoFocus
            />
          </div>
        ) : error ? null : (
          <Loading />
        )}
        {opened && problems ? (
          <Alert color="yellow" title="Fix this to save" role="status">
            {problems.slice(0, 5).map((p) => (
              <Text key={p} size="sm">
                {p}
              </Text>
            ))}
            {problems.length > 5 ? <Text size="sm">And {problems.length - 5} more.</Text> : null}
          </Alert>
        ) : null}
        {error ? (
          <Alert color="red" title="Not saved">
            {error}
          </Alert>
        ) : null}
        <Group justify="flex-end">
          <Button variant="default" onClick={close}>
            Cancel
          </Button>
          <Button onClick={save} loading={busy} disabled={!story || !changed}>
            Save as new version
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
