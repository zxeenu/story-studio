import { Alert, Button, Code, Group, List, Stack, Switch, Text } from "@mantine/core";
import { modals } from "@mantine/modals";
import type { PartStatus } from "@vd/pipeline";
import { useState } from "react";
import { api, showError, useLoad } from "./api";
import { Loading } from "./Loading";

type Post = PartStatus["posts"][number];
const DRAFT: Record<NonNullable<Post["draftState"]>, string> = {
  waiting: "Waiting to be sent to TikTok",
  sending: "Sending to TikTok",
  processing: "TikTok is processing it",
  sent: "In your TikTok inbox",
  posted: "Posted from TikTok",
  failed: "Not sent to TikTok",
};

export function draftText(part: PartStatus) {
  const state = part.posts.find((p) => p.channel === "tiktok")?.draftState;
  return state ? { text: DRAFT[state], failed: state === "failed" } : null;
}

/** On the Settings page: which account drafts go to, and whether they go by themselves. */
export function TikTokConnection({
  autoSend,
  busy,
  onAutoSend,
}: {
  autoSend: boolean;
  busy: boolean;
  onAutoSend: (value: boolean) => void;
}) {
  const tiktok = useLoad(api.tiktok);
  if (tiktok.error) return <Alert color="red">{tiktok.error}</Alert>;
  if (!tiktok.data) return <Loading />;
  const { ready, account } = tiktok.data;
  if (!ready) {
    return (
      <Alert color="gray" title="Send videos to TikTok's drafts">
        <Text size="sm" mb="xs">
          This needs a free TikTok developer app, which you set up once:
        </Text>
        <List type="ordered" size="sm" spacing={4}>
          <List.Item>
            Create an app at{" "}
            <a href="https://developers.tiktok.com/apps" target="_blank" rel="noreferrer">
              developers.tiktok.com/apps
            </a>
            , with a sandbox that has your account as a target user.
          </List.Item>
          <List.Item>
            Add <b>Login Kit</b> for desktop, with this redirect address:{" "}
            <Code>http://localhost:*/api/tiktok/callback/</Code>
          </List.Item>
          <List.Item>
            Add <b>Content Posting API</b>, and the scopes <Code>user.info.basic</Code> and <Code>video.upload</Code>.
          </List.Item>
          <List.Item>
            Put its client key and secret in <Code>.env</Code> as <Code>TIKTOK_CLIENT_KEY</Code> and{" "}
            <Code>TIKTOK_CLIENT_SECRET</Code>, then restart the studio.
          </List.Item>
        </List>
      </Alert>
    );
  }
  const disconnect = () => api.disconnectTikTok().then(tiktok.reload, showError("Couldn't disconnect TikTok"));
  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Text size="sm">
          {account ? (
            <>
              Drafts go to <b>{account.name}</b>.
            </>
          ) : (
            "No TikTok account is connected."
          )}
        </Text>
        {account ? (
          <Button size="xs" variant="default" onClick={disconnect}>
            Disconnect TikTok
          </Button>
        ) : (
          <Button
            size="xs"
            onClick={() =>
              api.connectTikTok().then(({ url }) => location.assign(url), showError("Couldn't connect TikTok"))
            }
          >
            Connect TikTok
          </Button>
        )}
      </Group>
      <Switch
        label="Send approved videos to TikTok's drafts automatically"
        description="Applies to videos approved from now on. You still finish and post each one on your phone."
        checked={autoSend}
        disabled={busy || (!account && !autoSend)}
        onChange={(e) => onAutoSend(e.currentTarget.checked)}
      />
    </Stack>
  );
}

/** In the post kit: send one part, and see where it is. */
export function SendDraft({
  runId,
  number,
  post,
  reload,
}: {
  runId: string;
  number: number;
  post: Post | undefined;
  reload: () => Promise<void>;
}) {
  const tiktok = useLoad(api.tiktok);
  const [busy, setBusy] = useState(false);
  const state = post?.draftState ?? null;
  const arrived = state === "sent" || state === "posted";
  if (!tiktok.data?.account && !state)
    return (
      <Text size="sm">
        <a href="#/settings">Connect TikTok in Settings</a> to send this to your drafts.
      </Text>
    );
  const send = async (again: boolean) => {
    setBusy(true);
    await api.sendDraft(runId, number, again).then(reload, showError("Couldn't send it to TikTok"));
    setBusy(false);
  };
  const askAgain = () =>
    modals.openConfirmModal({
      title: "Send another copy to TikTok?",
      children: <Text>TikTok already has this part. Do this if you discarded that draft.</Text>,
      labels: { confirm: "Send another copy", cancel: "Cancel" },
      onConfirm: () => void send(true),
    });
  return (
    <Alert
      color={state === "failed" ? "red" : arrived ? "teal" : "gray"}
      title={state ? DRAFT[state] : "Send to TikTok's drafts"}
      role="status"
    >
      <Stack gap="xs" align="flex-start">
        {post?.draftError ? <Text size="sm">{post.draftError}</Text> : null}
        {state === "sent" ? (
          <Text size="sm">
            Open the notification in TikTok's inbox to finish it. TikTok drafts don't carry a caption, so copy it from
            here.
          </Text>
        ) : null}
        {!state ? <Text size="sm">You finish it in the TikTok app. The caption has to be copied over.</Text> : null}
        {!state || state === "failed" ? (
          <Button size="xs" loading={busy} disabled={!tiktok.data?.account} onClick={() => send(false)}>
            {state ? "Try sending again" : "Send to drafts"}
          </Button>
        ) : null}
        {arrived ? (
          <Button size="xs" variant="default" loading={busy} disabled={!tiktok.data?.account} onClick={askAgain}>
            Send again
          </Button>
        ) : null}
      </Stack>
    </Alert>
  );
}
