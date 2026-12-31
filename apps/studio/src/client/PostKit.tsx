import {
  Alert,
  Button,
  Checkbox,
  CopyButton,
  Group,
  Image,
  Modal,
  SegmentedControl,
  Stack,
  Tabs,
  Text,
  Textarea,
  TextInput,
} from "@mantine/core";
import { CHANNEL_IDS, channelCaption, channelOf, channelWarnings, type ChannelId } from "@vd/core";
import type { Settings } from "@vd/db";
import type { PartStatus, RunStatus } from "@vd/pipeline";
import { useEffect, useRef, useState } from "react";
import { api, clock, showError } from "./api";
import { SendDraft } from "./TikTok";

type Reload = () => Promise<void>;
const postOn = (part: PartStatus, channel: ChannelId) => part.posts.find((p) => p.channel === channel);

/** Everything needed to post an approved video, channel by channel. */
export function PostKit({
  run,
  settings,
  onClose,
  reload,
}: {
  run: RunStatus | null;
  settings: Settings | null;
  onClose: () => void;
  reload: Reload;
}) {
  return (
    <Modal opened={!!run && !!settings} onClose={onClose} title={`Post “${run?.title ?? ""}”`} size="xl">
      {run && settings ? <Kit run={run} settings={settings} onClose={onClose} reload={reload} /> : null}
    </Modal>
  );
}

function Kit({
  run,
  settings,
  onClose,
  reload,
}: {
  run: RunStatus;
  settings: Settings;
  onClose: () => void;
  reload: Reload;
}) {
  const postedOn = (id: ChannelId) => run.parts.filter((p) => postOn(p, id)?.postedAt).length;
  // A channel that was turned off stays while something is marked as posted there.
  const channels = CHANNEL_IDS.filter((id) => settings.channels[id].enabled || postedOn(id));
  const nextPart = (id: ChannelId) => (run.parts.find((p) => !postOn(p, id)?.postedAt) ?? run.parts[0]!).number;
  const [channel, setChannel] = useState<ChannelId | undefined>(
    () => channels.find((id) => postedOn(id) < run.parts.length) ?? channels[0],
  );
  const [number, setNumber] = useState(() => (channel ? nextPart(channel) : 1));
  const part = run.parts.find((p) => p.number === number);
  const unapprove = async () => {
    await api.approve(run.runId, false).then(onClose, showError("Couldn't take back the approval"));
    await reload();
  };
  return (
    <Stack>
      {!channel || !part ? (
        <Text>
          No channels are turned on. <a href="#/settings">Choose them in Settings</a>.
        </Text>
      ) : (
        <>
          <Tabs
            value={channel}
            onChange={(v) => {
              if (v) {
                setChannel(v as ChannelId);
                setNumber(nextPart(v as ChannelId));
              }
            }}
          >
            <Tabs.List>
              {channels.map((id) => (
                <Tabs.Tab key={id} value={id}>
                  {channelOf(id).name}
                  {postedOn(id) ? `, ${postedOn(id)} of ${run.parts.length}` : ""}
                </Tabs.Tab>
              ))}
            </Tabs.List>
          </Tabs>
          {run.parts.length > 1 ? (
            <SegmentedControl
              aria-label="Part"
              value={String(number)}
              onChange={(v) => setNumber(Number(v))}
              style={{ alignSelf: "flex-start" }}
              data={run.parts.map((p) => ({
                value: String(p.number),
                label: `Part ${p.number}${postOn(p, channel)?.postedAt ? ", posted" : ""}`,
              }))}
            />
          ) : null}
          <Text size="sm">{channelOf(channel).aiNote}</Text>
          <Post
            key={`${channel} ${number}`}
            run={run}
            part={part}
            channel={channel}
            hashtags={settings.channels[channel].hashtags}
            reload={reload}
          />
        </>
      )}
      {run.parts.some((p) => p.posts.some((x) => x.postedAt)) ? null : (
        <Group justify="flex-end">
          <Button size="xs" variant="subtle" color="red" onClick={unapprove}>
            Take back approval
          </Button>
        </Group>
      )}
    </Stack>
  );
}

function Post({
  run,
  part,
  channel,
  hashtags,
  reload,
}: {
  run: RunStatus;
  part: PartStatus;
  channel: ChannelId;
  hashtags: string[];
  reload: Reload;
}) {
  const { titleLimit, linkExample, drafts } = channelOf(channel);
  const post = postOn(part, channel);
  const usual = channelCaption(part.description, hashtags).trim();
  const savedCaption = post?.caption ?? usual;
  const video = useRef<HTMLVideoElement>(null);
  const [caption, setCaption] = useState(savedCaption);
  const [url, setUrl] = useState(post?.url ?? "");
  const [error, setError] = useState<string | null>(null);
  const title = `${run.title}${run.parts.length > 1 ? ` (Part ${part.number}/${run.parts.length})` : ""}`;
  const file = `/media/ready/${encodeURIComponent(run.runId)}/${part.file}`;
  const name = `${run.title} part ${part.number}`;
  const cover = api.cover(run.runId, part.number, part.coverAt);
  const keep = async (work: Promise<unknown>) => {
    setError(null);
    await work.then(reload, (e: Error) => setError(e.message));
  };
  const save = (change: Parameters<typeof api.savePost>[3]) =>
    keep(api.savePost(run.runId, part.number, channel, change));
  // One change each, so a bad link doesn't hold back the caption.
  const textChanges = () => [
    ...(caption.trim() !== savedCaption ? [{ caption: caption.trim() === usual ? "" : caption.trim() }] : []),
    ...(url.trim() !== (post?.url ?? "") ? [{ url: url.trim() }] : []),
  ];
  const saveText = async () => {
    for (const change of textChanges()) await save(change);
    if (!caption.trim()) setCaption(usual);
  };
  // Closing the window or switching parts doesn't always leave the field first.
  const unsaved = useRef(textChanges);
  unsaved.current = textChanges;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when it closes; each part and channel has its own copy
  useEffect(
    () => () => {
      for (const change of unsaved.current())
        void api
          .savePost(run.runId, part.number, channel, change)
          .then(reload, showError("Couldn't save your last change"));
    },
    [],
  );
  return (
    <div className="kit">
      <Stack gap="xs">
        <video ref={video} controls preload="metadata" src={file} />
        <Button component="a" size="xs" href={file} download={`${name}.mp4`}>
          Download video
        </Button>
        <Button
          size="xs"
          variant="default"
          onClick={() => {
            if (video.current)
              void keep(api.saveCover(run.runId, part.number, Math.round(video.current.currentTime * 100) / 100));
          }}
        >
          Use this moment as cover
        </Button>
      </Stack>
      <Stack gap="md">
        {drafts ? <SendDraft runId={run.runId} number={part.number} post={post} reload={reload} /> : null}
        {titleLimit ? (
          <div>
            <Text size="sm" fw={600}>
              Title
            </Text>
            <Text style={{ overflowWrap: "anywhere" }}>{title}</Text>
            <CopyButton value={title}>
              {({ copied, copy }) => (
                <Button size="xs" variant="default" mt="xs" onClick={copy}>
                  {copied ? "Copied" : "Copy title"}
                </Button>
              )}
            </CopyButton>
          </div>
        ) : null}
        <div>
          <Textarea
            label={titleLimit ? "Description" : "Caption"}
            description="Changes here are only for this channel. Clear it to go back to the usual text."
            autosize
            minRows={5}
            maxRows={12}
            value={caption}
            onChange={(e) => setCaption(e.currentTarget.value)}
            onBlur={saveText}
          />
          <CopyButton value={caption.trim()}>
            {({ copied, copy }) => (
              <Button size="xs" variant="default" mt="xs" onClick={copy}>
                {copied ? "Copied" : titleLimit ? "Copy description" : "Copy caption"}
              </Button>
            )}
          </CopyButton>
          {channelWarnings(channel, { title, caption: caption.trim(), duration: part.duration }).map((w) => (
            <Alert key={w} color="yellow" mt="xs">
              {w}
            </Alert>
          ))}
        </div>
        <Group align="flex-end" wrap="nowrap">
          <Image src={cover} alt={`Cover of part ${part.number}`} w={90} radius="md" />
          <Stack gap={6}>
            <Text size="sm">Cover image, from {clock(part.coverAt)}</Text>
            <Button component="a" size="xs" variant="default" href={cover} download={`${name} cover.jpg`}>
              Download cover
            </Button>
          </Stack>
        </Group>
        <Checkbox
          label={
            post?.postedAt
              ? `Posted ${new Date(post.postedAt).toLocaleDateString([], { dateStyle: "medium" })}`
              : "Posted"
          }
          checked={!!post?.postedAt}
          onChange={(e) => save({ posted: e.currentTarget.checked })}
        />
        <TextInput
          label="Link to the post"
          placeholder={linkExample}
          value={url}
          onChange={(e) => setUrl(e.currentTarget.value)}
          onBlur={saveText}
        />
        {post?.url ? (
          <Text size="sm">
            <a href={post.url} target="_blank" rel="noreferrer">
              Open the post
            </a>
          </Text>
        ) : null}
        {error ? <Alert color="red">{error}</Alert> : null}
      </Stack>
    </div>
  );
}
