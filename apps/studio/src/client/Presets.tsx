/** Voices with a name, that stories refer to. */
import { ActionIcon, Button, Group, Modal, NumberInput, Stack, Text, TextInput, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { IconTrash } from "@tabler/icons-react";
import { isPaid } from "@vd/core";
import { useState } from "react";
import { api, type PresetInfo, showError, useLoad, type Voices } from "./api";
import { UsedBy } from "./Pieces";
import { SAMPLE, VoicePicker } from "./VoicePicker";

const nameOf = (id: string, voices: Voices | null) =>
  [...(voices?.elevenlabs ?? []), ...(voices?.kokoro ?? [])].find((v) => v.id === id)?.name.split(" - ")[0] ?? id;

/** On the Library page. */
export function VoicePresets() {
  const presets = useLoad(api.presets);
  const voices = useLoad(api.voices);
  const [form, setForm] = useState<"new" | PresetInfo | null>(null);
  const remove = (p: PresetInfo) =>
    modals.openConfirmModal({
      title: `Delete ${p.name}?`,
      children: (
        <Text size="sm">
          {p.usedBy.length
            ? "The stories that use it keep this voice, but no longer change along."
            : "No story uses it."}
        </Text>
      ),
      labels: { confirm: "Delete preset", cancel: "Keep it" },
      confirmProps: { color: "red" },
      onConfirm: () => void api.deletePreset(p.name).then(presets.reload, showError("Couldn't delete the preset")),
    });
  return (
    <section>
      <Group justify="space-between" mb="sm">
        <Title order={2} fz="xl">
          Voice presets
        </Title>
        <Button variant="default" onClick={() => setForm("new")}>
          New preset
        </Button>
      </Group>
      <Text size="sm" mb="md" maw={720}>
        A voice with a name of its own. Change it here, and every story that uses it changes along. When an AI writes a
        character with the same name, such as Bean, that character gets this voice.
      </Text>
      {presets.data?.length === 0 ? <Text>None yet.</Text> : null}
      <Stack gap="xs">
        {presets.data?.map((p) => (
          <Group key={p.name} className="run preset" justify="space-between" gap="sm">
            <div>
              <Text fw={600}>{p.name}</Text>
              <Text size="sm">
                {nameOf(p.voice, voices.data)} ({isPaid(p.voice) ? "ElevenLabs" : "free"})
                {p.speed ? `, speed ${p.speed}` : ""}, <UsedBy titles={p.usedBy} />
              </Text>
            </div>
            <Group gap="xs">
              <Button size="xs" variant="default" onClick={() => setForm(p)}>
                Change
              </Button>
              <ActionIcon variant="subtle" color="red" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>
                <IconTrash size={17} />
              </ActionIcon>
            </Group>
          </Group>
        ))}
      </Stack>
      <Modal opened={!!form} onClose={() => setForm(null)} title={form === "new" ? "New preset" : "Change preset"}>
        {form ? (
          <PresetForm
            preset={form === "new" ? null : form}
            voices={voices.data}
            onDone={() => {
              setForm(null);
              void presets.reload();
            }}
          />
        ) : null}
      </Modal>
    </section>
  );
}

function PresetForm({
  preset,
  voices,
  onDone,
}: {
  preset: PresetInfo | null;
  voices: Voices | null;
  onDone: () => void;
}) {
  const [name, setName] = useState(preset?.name ?? "");
  const [voice, setVoice] = useState(preset?.voice ?? "kokoro:af_heart");
  const [speed, setSpeed] = useState<number | null>(preset?.speed ?? null);
  const [busy, setBusy] = useState(false);
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const next = { name: name.trim(), voice, speed };
    await (preset ? api.changePreset(preset.name, next) : api.addPreset(next)).then((done) => {
      const changed = (done as { changed?: number }).changed;
      if (changed) notifications.show({ message: changed === 1 ? "1 story changed." : `${changed} stories changed.` });
      onDone();
    }, showError("Couldn't save the preset"));
    setBusy(false);
  };
  const used = preset?.usedBy.length ?? 0;
  return (
    <form onSubmit={save}>
      <Stack gap="md">
        <TextInput
          label="Name"
          placeholder="Bean, or Narrator, deep and slow"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.currentTarget.value)}
        />
        <div>
          <Text size="sm" fw={500}>
            Voice
          </Text>
          <VoicePicker compact story={SAMPLE} voices={voices} health={null} value={voice} onPick={setVoice} />
        </div>
        <NumberInput
          label="Speed as the narrator"
          description="0.7 to 1.2. Left empty, it reads at its normal pace. Characters follow their story."
          min={0.7}
          max={1.2}
          step={0.05}
          decimalScale={2}
          value={speed ?? ""}
          onChange={(v) => setSpeed(typeof v === "number" ? v : null)}
        />
        {used ? (
          <Text size="sm">
            {used === 1 ? "1 story uses it and changes" : `${used} stories use it and change`} right away. Finished
            videos stay as they are, and a story with a video gets a new version.
            {isPaid(voice) && voice !== preset?.voice ? " New voiceovers in this voice cost ElevenLabs credits." : ""}
          </Text>
        ) : null}
        <Button type="submit" loading={busy} disabled={!name.trim()} style={{ alignSelf: "start" }}>
          {preset ? "Save" : "Add preset"}
        </Button>
      </Stack>
    </form>
  );
}

type Choice = { name: string; voice: string; speed: number | null };
/** In the voice picker: the presets to choose from, and a way to make one of the voice that is chosen now. */
export function PresetChoices({
  voices,
  voice,
  chosen,
  speed,
  onChoose,
}: {
  voices: Voices | null;
  voice: string | null;
  chosen?: string;
  speed: number | null;
  onChoose: (preset: Choice) => void;
}) {
  const presets = useLoad(api.presets);
  const [name, setName] = useState("");
  if (!presets.data) return null;
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const preset = { name: name.trim(), voice: voice!, speed };
    await api.addPreset(preset).then(() => onChoose(preset), showError("Couldn't save the preset"));
  };
  return (
    <Stack gap="sm">
      {presets.data.length ? <Title order={4}>Your presets</Title> : null}
      {presets.data.map((p) => (
        <Group key={p.name} justify="space-between" wrap="nowrap" gap="sm">
          <div>
            <Text fw={600}>{p.name}</Text>
            <Text size="sm" c="dimmed">
              {nameOf(p.voice, voices)}
            </Text>
          </div>
          <Button size="xs" variant={p.name === chosen ? "filled" : "default"} onClick={() => onChoose(p)}>
            {p.name === chosen ? "Chosen" : "Choose"}
          </Button>
        </Group>
      ))}
      {voice && !chosen ? (
        <form onSubmit={add}>
          <Group align="end" gap="sm">
            <TextInput
              label={`Save ${nameOf(voice, voices)} as a preset`}
              placeholder="A name for it"
              maxLength={40}
              value={name}
              onChange={(e) => setName(e.currentTarget.value)}
              style={{ flex: 1 }}
            />
            <Button type="submit" variant="default" disabled={!name.trim()}>
              Save
            </Button>
          </Group>
        </form>
      ) : null}
    </Stack>
  );
}
