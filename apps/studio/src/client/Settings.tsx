import { Alert, Stack, Switch, TagsInput, Text, Title } from "@mantine/core";
import { CHANNEL_IDS, channelOf } from "@vd/core";
import type { SettingsChange } from "@vd/db";
import { useState } from "react";
import { api, showError, useLoad } from "./api";
import { Loading } from "./Loading";
import { Backups } from "./Backups";
import { TikTokConnection } from "./TikTok";

export function SettingsPage() {
  const settings = useLoad(api.settings);
  const [busy, setBusy] = useState(false);
  if (settings.error) return <Alert color="red" maw={700} mx="auto">{settings.error}</Alert>;
  if (!settings.data) return <Loading page />;
  const { autoApprove, channels } = settings.data;
  const save = async (change: SettingsChange) => {
    setBusy(true);
    await api.saveSettings(change).catch(showError("Couldn't save the setting"));
    await settings.reload();
    setBusy(false);
  };
  return (
    <Stack maw={700} mx="auto" gap="md">
      <Title order={2} fz="xl">Settings</Title>
      <section className="run">
        <Title order={3} fz="lg" mb="xs">Approval</Title>
        <Text size="sm" mb="md">Only approved videos can be posted. You approve each one on the Videos page, unless you turn this on.</Text>
        <Switch size="md" label="Approve new videos automatically" description="Applies to videos that finish from now on. Quick drafts are never approved."
          checked={autoApprove} disabled={busy} onChange={(e) => save({ autoApprove: e.currentTarget.checked })} />
      </section>
      <section className="run">
        <Title order={3} fz="lg" mb="xs">Channels</Title>
        <Text size="sm" mb="md">The post kit has everything you need for each channel you turn on. You post by hand. TikTok can also receive approved videos as drafts, to finish on your phone.</Text>
        <Stack gap="lg">
          {CHANNEL_IDS.map((id) => {
            const { name } = channelOf(id);
            const config = channels[id];
            return (
              <Stack key={id} gap="xs">
                <Switch size="md" label={name} checked={config.enabled} disabled={busy} onChange={(e) => save({ channels: { [id]: { ...config, enabled: e.currentTarget.checked } } })} />
                {config.enabled ? (
                  <TagsInput label={`Hashtags to add on ${name}`} placeholder="Type one and press Enter" maxTags={10} splitChars={[",", " "]} value={config.hashtags}
                    onChange={(tags) => save({ channels: { [id]: { ...config, hashtags: [...new Set(tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean))] } } })} />
                ) : null}
                {config.enabled && channelOf(id).drafts ? <TikTokConnection autoSend={config.autoSend} busy={busy} onAutoSend={(autoSend) => save({ channels: { [id]: { ...config, autoSend } } })} /> : null}
              </Stack>
            );
          })}
        </Stack>
      </section>
      <Backups />
    </Stack>
  );
}
