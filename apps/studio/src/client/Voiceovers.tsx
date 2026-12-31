import { ActionIcon, Alert, Menu, Stack, Text, Title } from "@mantine/core";
import { modals } from "@mantine/modals";
import { IconDots } from "@tabler/icons-react";
import { ADAM } from "@vd/core";
import { api, clock, showError, useLoad, type SavedVoiceover } from "./api";
import { Loading } from "./Loading";
import { PlayButton, UsedBy, useLongList } from "./Pieces";

/** On the Library page: every voiceover made so far. */
export function Voiceovers() {
  const saved = useLoad(api.voiceovers);
  const voices = useLoad(api.voices);
  const known = [...(voices.data?.elevenlabs ?? []), ...(voices.data?.kokoro ?? [])];
  const nameOf = (v: SavedVoiceover) =>
    known.find((x) => x.id === v.voice)?.name.split(" - ")[0] ?? (v.voice === ADAM ? "Adam" : "Unknown voice");
  const list = useLongList(saved.data ?? [], {
    size: 12,
    label: "Search voiceovers",
    placeholder: "Search by words, voice or story",
    text: (v) => `${nameOf(v)} ${v.paid ? "elevenlabs" : "kokoro"} ${v.usedBy.join(" ")} ${v.text}`,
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
        <Stack gap={8}>
          {list.search}
          <div className="paged voiceovers" ref={list.top}>
            {list.shown.map((v) => (
              <div key={v.id} className="sound">
                <PlayButton src={v.url} name={v.text.slice(0, 40)} />
                <div className="asset-text">
                  <Text fw={600} lineClamp={1} title={v.text}>
                    {v.text}
                  </Text>
                  <Text size="sm" c="dimmed">
                    {nameOf(v)}, {v.paid ? "ElevenLabs" : "Kokoro"}
                    {v.speed === 1 ? "" : `, speed ${v.speed}`}, {clock(v.duration)},{" "}
                    {new Date(v.madeAt).toLocaleDateString([], { dateStyle: "medium" })}, <UsedBy titles={v.usedBy} />
                  </Text>
                </div>
                <Menu position="bottom-end">
                  <Menu.Target>
                    <ActionIcon variant="subtle" size={30} aria-label="More for this voiceover">
                      <IconDots size={18} />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown>
                    <Menu.Item
                      component="a"
                      href={v.url}
                      download={`${v.text
                        .split(/\s+/)
                        .slice(0, 6)
                        .join(" ")
                        .replace(/[^\p{L}\p{N} ]/gu, "")} - ${nameOf(v)}.${v.paid ? "mp3" : "wav"}`}
                    >
                      Download
                    </Menu.Item>
                    <Menu.Item color="red" onClick={() => remove(v)}>
                      Delete
                    </Menu.Item>
                  </Menu.Dropdown>
                </Menu>
              </div>
            ))}
          </div>
          {list.pages}
        </Stack>
      )}
    </section>
  );
}
