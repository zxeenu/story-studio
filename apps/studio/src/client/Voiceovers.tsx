import { Alert, Button, Group, Stack, Text, TextInput, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconSearch } from "@tabler/icons-react";
import { ADAM } from "@vd/core";
import { useState } from "react";
import { api, clock, showError, useLoad, type SavedVoiceover } from "./api";
import { Loading } from "./Loading";

const PAGE = 20;

/** On the Library page: every voiceover made so far. */
export function Voiceovers() {
  const saved = useLoad(api.voiceovers);
  const voices = useLoad(api.voices);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const known = [...(voices.data?.elevenlabs ?? []), ...(voices.data?.kokoro ?? [])];
  const nameOf = (v: SavedVoiceover) =>
    known.find((x) => x.id === v.voice)?.name.split(" - ")[0] ?? (v.voice === ADAM ? "Adam" : "Unknown voice");
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = (saved.data ?? []).filter((v) => {
    const all = `${nameOf(v)} ${v.paid ? "elevenlabs" : "kokoro"} ${v.usedBy.join(" ")} ${v.text}`.toLowerCase();
    return words.every((w) => all.includes(w));
  });
  const remove = (v: SavedVoiceover) =>
    modals.openConfirmModal({
      title: "Delete this voiceover?",
      children: (
        <Text>
          {v.usedBy.length ? `It's used by ${v.usedBy.join(", ")}. ` : "No story uses it now. "}
          {v.paid
            ? `Making it again would use about ${v.text.length.toLocaleString()} ElevenLabs characters.`
            : "It can be made again for free."}{" "}
          Finished videos keep their sound.
        </Text>
      ),
      labels: { confirm: "Delete voiceover", cancel: "Keep it" },
      confirmProps: { color: "red" },
      onConfirm: () => void api.deleteVoiceover(v.id).then(saved.reload, showError("Couldn't delete the voiceover")),
    });
  return (
    <section>
      <Title order={2} fz="xl" mb="xs">
        Voiceovers
      </Title>
      <Text size="sm" mb="sm">
        Every voice you make is kept here. A story with the same words, voice and speed uses it again, at no extra cost.
      </Text>
      {saved.error ? (
        <Alert color="red">{saved.error}</Alert>
      ) : !saved.data ? (
        <Loading />
      ) : !saved.data.length ? (
        <Text>None yet. They appear here once a story has a voice.</Text>
      ) : (
        <Stack gap="sm">
          <TextInput
            aria-label="Search voiceovers"
            placeholder="Search by words, voice or story"
            leftSection={<IconSearch size={16} />}
            value={search}
            onChange={(e) => {
              setSearch(e.currentTarget.value);
              setShown(PAGE);
            }}
          />
          {!matching.length ? <Text role="status">No voiceovers match “{search.trim()}”.</Text> : null}
          {matching.slice(0, shown).map((v) => (
            <Group key={v.id} className="run" align="center" gap="lg">
              <Stack gap={6} style={{ flex: 1, minWidth: 220 }}>
                <Text fw={600} lineClamp={2}>
                  {v.text}
                </Text>
                <Text size="sm" c="dimmed">
                  {nameOf(v)}, {v.paid ? "ElevenLabs" : "Kokoro"}
                  {v.speed === 1 ? "" : `, speed ${v.speed}`}, {clock(v.duration)}, {(v.size / 1e6).toFixed(1)} MB,{" "}
                  {new Date(v.madeAt).toLocaleDateString([], { dateStyle: "medium" })}
                  {v.usedBy.length ? `, used by ${v.usedBy.join(", ")}` : ""}
                </Text>
                <audio src={v.url} controls preload="none" style={{ width: "100%", height: 36 }} />
              </Stack>
              <Group gap="xs">
                <Button
                  component="a"
                  size="xs"
                  variant="default"
                  href={v.url}
                  download={`${v.text
                    .split(/\s+/)
                    .slice(0, 6)
                    .join(" ")
                    .replace(/[^\p{L}\p{N} ]/gu, "")} - ${nameOf(v)}.${v.paid ? "mp3" : "wav"}`}
                >
                  Download
                </Button>
                <Button size="xs" variant="subtle" color="red" onClick={() => remove(v)}>
                  Delete
                </Button>
              </Group>
            </Group>
          ))}
          {matching.length > shown ? (
            <Button variant="default" onClick={() => setShown(shown + PAGE)}>
              Show more ({matching.length - shown})
            </Button>
          ) : null}
        </Stack>
      )}
    </section>
  );
}
