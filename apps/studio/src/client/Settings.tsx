import { Alert, Input, SegmentedControl, Stack, Switch, TagsInput, Text, Title } from "@mantine/core";
import { CHANNEL_IDS, channelOf, MAX_PARTS, storySchema } from "@vd/core";
import type { SettingsChange } from "@vd/db";
import { useState } from "react";
import { AiPicker } from "./AiPicker";
import { StylePicker } from "./StylePicker";
import { api, showError, useLoad } from "./api";
import { BackgroundPicker } from "./BackgroundPicker";
import { Loading } from "./Loading";
import { Backups } from "./Backups";
import { TikTokConnection } from "./TikTok";
import { VoicePicker } from "./VoicePicker";

/** Something for the voices to read out. */
const SAMPLE = storySchema.parse({
  title: "Sample",
  voice: "kokoro:af_heart",
  speed: 0.95,
  scenes: [{ text: "My sister stopped her own wedding to read out my bank statements. I had already sold the cake." }],
});

export function SettingsPage() {
  const settings = useLoad(api.settings);
  const requests = useLoad(api.requests);
  const assets = useLoad(api.assets);
  const styles = useLoad(api.styles);
  const voices = useLoad(api.voices);
  const drafts = useLoad(api.drafts, 10_000);
  const [busy, setBusy] = useState(false);
  if (settings.error)
    return (
      <Alert color="red" maw={700} mx="auto">
        {settings.error}
      </Alert>
    );
  if (!settings.data) return <Loading page />;
  const { autoApprove, channels, telegram, newBackground } = settings.data;
  const save = async (change: SettingsChange) => {
    setBusy(true);
    await api.saveSettings(change).catch(showError("Couldn't save the setting"));
    await settings.reload();
    setBusy(false);
  };
  return (
    <Stack maw={700} mx="auto" gap="md">
      <Title order={2} fz="xl">
        Settings
      </Title>
      <section className="run">
        <Title order={3} fz="lg" mb="xs">
          Approval
        </Title>
        <Text size="sm" mb="md">
          Only approved videos can be posted. You approve each one on the Videos page, unless you turn this on.
        </Text>
        <Switch
          size="md"
          label="Approve new videos automatically"
          description="Applies to videos that finish from now on. Quick drafts are never approved."
          checked={autoApprove}
          disabled={busy}
          onChange={(e) => save({ autoApprove: e.currentTarget.checked })}
        />
      </section>
      <section className="run">
        <Title order={3} fz="lg" mb="xs">
          New stories
        </Title>
        <BackgroundPicker
          label="Background"
          none="The usual one"
          value={newBackground}
          assets={assets.data}
          reloadAssets={assets.reload}
          onPick={(background) => save({ newBackground: background })}
        />
        <Text size="xs" c="dimmed" mt={4}>
          For stories you start or have written in the studio. You can still change each one. New episodes keep the look
          of their series, and Telegram requests have their own choice below.
        </Text>
      </section>
      <section className="run">
        <Title order={3} fz="lg" mb="xs">
          Channels
        </Title>
        <Text size="sm" mb="md">
          The post kit has everything you need for each channel you turn on. You post by hand. TikTok can also receive
          approved videos as drafts, to finish on your phone.
        </Text>
        <Stack gap="lg">
          {CHANNEL_IDS.map((id) => {
            const { name } = channelOf(id);
            const config = channels[id];
            return (
              <Stack key={id} gap="xs">
                <Switch
                  size="md"
                  label={name}
                  checked={config.enabled}
                  disabled={busy}
                  onChange={(e) => save({ channels: { [id]: { ...config, enabled: e.currentTarget.checked } } })}
                />
                {config.enabled ? (
                  <TagsInput
                    label={`Hashtags to add on ${name}`}
                    placeholder="Type one and press Enter"
                    maxTags={10}
                    splitChars={[",", " "]}
                    value={config.hashtags}
                    onChange={(tags) =>
                      save({
                        channels: {
                          [id]: {
                            ...config,
                            hashtags: [...new Set(tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))],
                          },
                        },
                      })
                    }
                  />
                ) : null}
                {config.enabled && channelOf(id).drafts ? (
                  <TikTokConnection
                    autoSend={config.autoSend}
                    busy={busy}
                    onAutoSend={(autoSend) => save({ channels: { [id]: { ...config, autoSend } } })}
                  />
                ) : null}
              </Stack>
            );
          })}
        </Stack>
      </section>
      {requests.data?.on ? (
        <section className="run">
          <Title order={3} fz="lg" mb="xs">
            Telegram requests
          </Title>
          <Text size="sm" mb="md">
            For the videos that people ask for with .story in a chat.
          </Text>
          <Stack gap="lg">
            <Switch
              size="md"
              label="Take new requests"
              description="While this is off, requests wait. Any that get older than 12 hours are skipped."
              checked={!telegram.paused}
              disabled={busy}
              onChange={(e) => save({ telegram: { ...telegram, paused: !e.currentTarget.checked } })}
            />
            <Input.Wrapper
              label="Most parts in one video"
              description="Each part is posted as its own message. Applies to stories that aren't written yet."
              labelElement="div"
            >
              <SegmentedControl
                aria-label="Most parts in one video"
                mt="xs"
                value={String(telegram.maxParts)}
                disabled={busy}
                onChange={(v) => save({ telegram: { ...telegram, maxParts: Number(v) } })}
                data={Array.from({ length: MAX_PARTS }, (_, i) => String(i + 1))}
              />
            </Input.Wrapper>
            <Input.Wrapper
              label="How long a part is"
              description="In minutes, at most. The story is written to fit, and if it's still too long, scenes are left out of the middle. The usual length is about a minute and a half, and is never cut."
              labelElement="div"
            >
              <SegmentedControl
                aria-label="How long a part is"
                mt="xs"
                value={String(telegram.maxSeconds)}
                disabled={busy}
                onChange={(v) => save({ telegram: { ...telegram, maxSeconds: v === "null" ? null : Number(v) } })}
                data={[
                  { value: "30", label: "0:30" },
                  { value: "45", label: "0:45" },
                  { value: "60", label: "1:00" },
                  { value: "90", label: "1:30" },
                  { value: "120", label: "2:00" },
                  { value: "180", label: "3:00" },
                  { value: "240", label: "4:00" },
                  { value: "300", label: "5:00" },
                  { value: "null", label: "Usual" },
                ]}
              />
            </Input.Wrapper>
            <AiPicker
              value={telegram.ai}
              data={drafts.data}
              disabled={busy}
              onChange={(ai) => save({ telegram: { ...telegram, ai } })}
            />
            <StylePicker
              label="Kind of story"
              value={telegram.style}
              styles={styles.data}
              disabled={busy}
              onChange={(style) => save({ telegram: { ...telegram, style } })}
            />
            <div>
              <VoicePicker
                story={SAMPLE}
                voices={voices.data && { elevenlabs: [], kokoro: voices.data.kokoro, problem: null }}
                health={null}
                value={telegram.narrator}
                none="The story writer chooses"
                onPick={(narrator) => save({ telegram: { ...telegram, narrator } })}
                onNone={() => save({ telegram: { ...telegram, narrator: null } })}
              />
              <Text size="xs" c="dimmed" mt={4}>
                Free voices only. Characters get other voices.
              </Text>
            </div>
            <div>
              <BackgroundPicker
                label="Background"
                none="The story writer chooses"
                value={telegram.background}
                assets={assets.data}
                reloadAssets={assets.reload}
                onPick={(background) => save({ telegram: { ...telegram, background } })}
              />
              <Text size="xs" c="dimmed" mt={4}>
                For stories that aren't written yet. While a clip of your own is chosen here, the story writer won't
                pick it for other stories.
              </Text>
            </div>
          </Stack>
        </section>
      ) : null}
      <Backups />
    </Stack>
  );
}
