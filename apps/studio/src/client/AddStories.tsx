import { Alert, Button, FileButton, Group, Stack, Text, Textarea } from "@mantine/core";
import type { Ingested } from "@vd/db/ingest";
import { useRef, useState } from "react";
import { api } from "./api";

const RESULT = { added: "added", "new version": "saved as version", unchanged: "is already in the studio, as version" };

type Props = {
  label: string;
  placeholder: string;
  /** Add one story as the next version of this one, whatever slug it has. */
  into?: string;
  onAdded?: (stories: Ingested[]) => void;
  /** Called when a link to one of the stories is followed. */
  onOpen?: () => void;
};

/** Puts stories into the database, from pasted text or JSON files. */
export function AddStories({ label, placeholder, into, onAdded, onOpen }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Ingested[]>([]);
  const resetFiles = useRef<() => void>(null);

  const add = async (read: () => Promise<{ name: string; text: string }[]>, after?: () => void) => {
    setBusy(true);
    setError(null);
    setAdded([]);
    try {
      const stories = await api.ingest(await read(), into);
      setAdded(stories);
      after?.();
      onAdded?.(stories);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const addFiles = (files: File[]) => {
    // Forget the choice, so the same file can be chosen again once it's fixed.
    resetFiles.current?.();
    if (files.length) void add(() => Promise.all(files.map(async (f) => ({ name: f.name, text: await f.text() }))));
  };

  return (
    <Stack gap="sm">
      <Textarea
        aria-label={label}
        placeholder={placeholder}
        autosize
        minRows={6}
        maxRows={16}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <Group gap="sm">
        <Button
          onClick={() =>
            add(
              async () => [{ name: "Pasted text", text }],
              () => setText(""),
            )
          }
          loading={busy}
          disabled={!text.trim()}
        >
          Add pasted text
        </Button>
        <FileButton
          multiple={!into}
          accept=".json,application/json"
          resetRef={resetFiles}
          onChange={(f: File | File[] | null) => addFiles(Array.isArray(f) ? f : f ? [f] : [])}
        >
          {(p) => (
            <Button {...p} variant="default" disabled={busy}>
              {into ? "Choose file" : "Choose files"}
            </Button>
          )}
        </FileButton>
      </Group>
      {error ? (
        <Alert color="red" style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
          {error}
        </Alert>
      ) : null}
      {added.map((s) => (
        <Alert key={s.slug} color="teal">
          <Group justify="space-between">
            <Text size="sm">
              “{s.title}” {RESULT[s.result]}
              {s.result === "added" ? "" : ` ${s.version}`}.
            </Text>
            {into ? null : (
              <Button component="a" size="xs" href={`#/stories/${encodeURIComponent(s.slug)}`} onClick={onOpen}>
                Open story
              </Button>
            )}
          </Group>
        </Alert>
      ))}
    </Stack>
  );
}
