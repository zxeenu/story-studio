import { modals } from "@mantine/modals";
import {
  Alert,
  Input,
  SegmentedControl,
  Stack,
  Switch,
  TagsInput,
  Text,
  TextInput,
  Title,
  UnstyledButton,
} from "@mantine/core";
import { BOT_MARK, botText, CHANNEL_IDS, channelOf, MAX_PARTS } from "@vd/core";
import type { SettingsChange } from "@vd/db";
import { useEffect, useState } from "react";
import { AiPicker } from "./AiPicker";
import { StylePicker } from "./StylePicker";
import { api, showError, useLoad } from "./api";
import { BackgroundPicker } from "./BackgroundPicker";
import { Loading } from "./Loading";
import { Backups } from "./Backups";
import { TikTokConnection } from "./TikTok";
import { PasswordSection } from "./PasswordSection";
import { SAMPLE, VoicePicker } from "./VoicePicker";

/** For people who asked their computer for less movement. */
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function SettingsPage() {
  // Again and again, because `.story-set` can change them from Telegram.
  const settings = useLoad(api.settings, 5000);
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
  const sections = [
    ["approval", "Approval"],
    ["new", "New stories"],
    ["channels", "Channels"],
    ...(requests.data?.on ? [["telegram", "Telegram requests"]] : []),
    ["password", "Password"],
    ["backups", "Backups"],
  ] as [string, string][];
  return (
    <div className="settings-page">
      <nav className="settings-nav" aria-label="Settings">
        {sections.map(([id, name]) => (
          <UnstyledButton
            key={id}
            className="story-link"
            onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: calm() ? "auto" : "smooth" })}
          >
            {name}
          </UnstyledButton>
        ))}
      </nav>
      <Stack gap="md">
        <section className="run" id="approval">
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
        <section className="run" id="new">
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
            For stories you start or have written in the studio. You can still change each one. New episodes keep the
            look of their series, and Telegram requests have their own choice below.
          </Text>
        </section>
        <section className="run" id="channels">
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
                              hashtags: [
                                ...new Set(tags.map((t) => t.replace(/[^\p{L}\p{N}_]/gu, "")).filter(Boolean)),
                              ],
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
          <section className="run" id="telegram">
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
                description="While this is off, requests wait, until they are too old."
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
                description="In minutes, about. The story is written to fit. The usual length is about a minute and a half."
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
              <Switch
                size="md"
                label="Cut stories that are too long"
                description={
                  telegram.maxSeconds === null
                    ? "The usual length is never cut."
                    : "Leaves scenes out of the middle until it fits. With this off, the whole story is kept, and a video can run over."
                }
                checked={telegram.cut && telegram.maxSeconds !== null}
                disabled={busy || telegram.maxSeconds === null}
                onChange={(e) => save({ telegram: { ...telegram, cut: e.currentTarget.checked } })}
              />
              <Input.Wrapper
                label="How much of a request is used"
                description="In letters. The rest of a longer message is ignored. Sprentor passes on 2,000 at most."
                labelElement="div"
              >
                <SegmentedControl
                  aria-label="How much of a request is used"
                  mt="xs"
                  value={String(telegram.maxLetters)}
                  disabled={busy}
                  onChange={(v) => save({ telegram: { ...telegram, maxLetters: v === "null" ? null : Number(v) } })}
                  data={[
                    { value: "150", label: "150" },
                    { value: "300", label: "300" },
                    { value: "500", label: "500" },
                    { value: "1000", label: "1,000" },
                    { value: "null", label: "All of it" },
                  ]}
                />
              </Input.Wrapper>
              <Input.Wrapper
                label="Skip requests older than"
                description="In hours. They are neither made nor posted. Sprentor doesn't allow more than 12."
                labelElement="div"
              >
                <SegmentedControl
                  aria-label="Skip requests older than"
                  mt="xs"
                  value={String(telegram.maxHours)}
                  disabled={busy}
                  onChange={(v) => save({ telegram: { ...telegram, maxHours: Number(v) } })}
                  data={["1", "2", "3", "6", "12"]}
                />
              </Input.Wrapper>
              <BotMessage
                label="Message with a video"
                description="{name} is who asked, and {title} is the story. The part is added when there's more than one."
                required
                value={telegram.caption}
                onSave={(caption) => save({ telegram: { ...telegram, caption } })}
              />
              <BotMessage
                label="Message when it doesn't work out"
                description="{name} is who asked. Leave it empty to say nothing."
                value={telegram.sorry}
                onSave={(sorry) => save({ telegram: { ...telegram, sorry } })}
              />
              <AiPicker
                forChat
                value={telegram.ai}
                data={drafts.data}
                disabled={busy}
                onChange={(ai) => save({ telegram: { ...telegram, ai } })}
              />
              <Switch
                label="Chaos"
                description="Every request gets a random kind of story, background, narrator speed and sound effects, whatever is chosen below."
                checked={telegram.chaos}
                disabled={busy}
                onChange={(e) => {
                  const set = (chaos: boolean) => save({ telegram: { ...telegram, chaos } });
                  if (e.currentTarget.checked) return void set(true);
                  modals.openConfirmModal({
                    title: "Turn off chaos?",
                    children: <Text size="sm">Stories will make sense again. Nobody asked for that.</Text>,
                    labels: { confirm: "Make it all normal", cancel: "Keep the chaos" },
                    confirmProps: { variant: "default" },
                    cancelProps: { variant: "filled", color: "red" },
                    onConfirm: () => void set(false),
                  });
                }}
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
        <PasswordSection />
        <div id="backups">
          <Backups />
        </div>
      </Stack>
    </div>
  );
}

type BotMessageProps = {
  label: string;
  description: string;
  value: string;
  required?: boolean;
  onSave: (text: string) => void;
};
/** A message the studio posts in a chat. It's saved when you leave the field. */
function BotMessage({ label, description, value, required, onSave }: BotMessageProps) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const done = () => {
    const next = text.trim();
    if (required && !next) setText(value);
    else if (next !== value) onSave(next);
  };
  return (
    <div>
      <TextInput
        label={label}
        description={description}
        maxLength={300}
        leftSection={BOT_MARK}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
        onBlur={done}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      <Text size="xs" c="dimmed" mt={4}>
        {text.trim()
          ? `Looks like: ${botText(text, { name: "Dave", title: "The Wedding Heist" })}`
          : "Nothing is posted."}
      </Text>
    </div>
  );
}
