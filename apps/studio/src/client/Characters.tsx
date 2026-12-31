import { ActionIcon, Button, Group, Select, Stack, Text, TextInput } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
import { spokenLines, type Story } from "@vd/core";
import { useEffect, useState } from "react";
import type { Health, Voices } from "./api";
import { VoicePicker } from "./VoicePicker";

export const voicesUsed = (story: Story) => [story.voice, ...spokenLines(story).story.map((l) => l.voice)];

/** The story's characters plus one more, in a free voice nobody has yet. */
export function withNewCharacter(story: Story, voices: Voices | null) {
  const characters = story.characters ?? [];
  const taken = new Set([story.voice, ...characters.map((c) => c.voice)]);
  let n = characters.length + 1;
  while (characters.some((c) => c.name === `Character ${n}`)) n++;
  const name = `Character ${n}`;
  return {
    name,
    characters: [...characters, { name, voice: voices?.kokoro.find((v) => !taken.has(v.id))?.id ?? "kokoro:am_voss" }],
  };
}

type Props = { story: Story; voices: Voices | null; health: Health | null; onChange: (change: Partial<Story>) => void };

export function Characters({ story, voices, health, onChange }: Props) {
  const characters = story.characters ?? [];
  const lines = (name: string) => story.scenes.filter((s) => s.character === name);
  /** Changes or removes one, along with the scenes they say. */
  const replace = (i: number, next: NonNullable<Story["characters"]>[number] | null) => {
    const { name } = characters[i]!;
    const left = characters.flatMap((c, n) => (n !== i ? [c] : next ? [next] : []));
    onChange({
      characters: left.length ? left : undefined,
      scenes:
        next?.name === name
          ? story.scenes
          : story.scenes.map((s) => (s.character === name ? { ...s, character: next?.name } : s)),
    });
  };
  return (
    <section aria-label="Characters">
      <Group justify="space-between">
        <Text size="sm" fw={500}>
          Characters
        </Text>
        <Button
          variant="subtle"
          size="compact-sm"
          onClick={() => onChange({ characters: withNewCharacter(story, voices).characters })}
        >
          Add character
        </Button>
      </Group>
      {characters.length ? (
        <Stack gap={6} mt={4}>
          {characters.map((c, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: a key from the name would lose the focus when it changes
            <Group key={i} gap="xs" wrap="nowrap">
              <NameInput
                name={c.name}
                taken={characters.filter((_, n) => n !== i).map((x) => x.name)}
                onRename={(name) => replace(i, { ...c, name })}
              />
              <VoicePicker
                compact
                story={story}
                text={lines(c.name)[0]?.text}
                voices={voices}
                health={health}
                value={c.voice}
                preset={c.preset}
                onPick={(voice) => replace(i, { name: c.name, voice })}
                onPreset={(p) => replace(i, { name: c.name, voice: p.voice, preset: p.name })}
              />
              <Text size="sm" c="dimmed" style={{ whiteSpace: "nowrap" }}>
                {lines(c.name).length === 1 ? "1 scene" : `${lines(c.name).length} scenes`}
              </Text>
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Remove ${c.name}. The narrator takes over their scenes`}
                onClick={() => replace(i, null)}
              >
                <IconTrash size={17} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
      ) : (
        <Text size="sm" c="dimmed">
          Only the narrator speaks. Add someone to give them a voice of their own.
        </Text>
      )}
    </section>
  );
}

/** Renames once you're done typing, so half a name never reaches the scenes. */
function NameInput({ name, taken, onRename }: { name: string; taken: string[]; onRename: (name: string) => void }) {
  const [text, setText] = useState(name);
  useEffect(() => setText(name), [name]);
  const next = text.trim();
  const problem = !next
    ? "They need a name"
    : next.toLowerCase() === "narrator"
      ? "The narrator is already set"
      : taken.includes(next)
        ? "That name is taken"
        : null;
  const done = () => {
    if (problem) setText(name);
    else if (next !== name) onRename(next);
  };
  return (
    <TextInput
      size="xs"
      style={{ flex: 1, minWidth: 90 }}
      aria-label="Character's name"
      maxLength={40}
      value={text}
      error={problem}
      onChange={(e) => setText(e.currentTarget.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
    />
  );
}

// Names never start with a space, so these can't clash with one.
const NARRATOR = " narrator";
const NEW = " new";

/** Who says a scene. */
export function WhoSelect({
  story,
  value,
  onChange,
  onNew,
}: {
  story: Story;
  value: string | null;
  onChange: (name: string | undefined) => void;
  onNew: () => void;
}) {
  const names = (story.characters ?? []).map((c) => c.name);
  return (
    <Select
      size="xs"
      w={170}
      aria-label="Who says this scene"
      allowDeselect={false}
      comboboxProps={{ width: "max-content", position: "bottom-start" }}
      data={[
        { value: NARRATOR, label: "Said by narrator" },
        ...names.map((n) => ({ value: n, label: `Said by ${n}` })),
        { value: NEW, label: "New character…" },
      ]}
      value={value ?? NARRATOR}
      onChange={(v) => (v === NEW ? onNew() : onChange(!v || v === NARRATOR ? undefined : v))}
    />
  );
}
