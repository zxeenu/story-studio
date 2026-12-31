import { Alert, Button, CopyButton, Select, Stack, Text, Textarea, Title, Typography } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { USUAL_STYLE } from "@vd/core";
import { useEffect, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AddStories } from "./AddStories";
import { api, useLoad } from "./api";
import { Loading } from "./Loading";
import { StylePicker } from "./StylePicker";
import { DraftList, WriteForMe } from "./Drafts";

export function Prompt() {
  const stories = useLoad(api.stories);
  const series = [...new Set(stories.data?.flatMap((s) => s.series?.name ?? []) ?? [])];
  const [name, setName] = useState<string | null>(null);
  const [style, setStyle] = useState(USUAL_STYLE);
  const styles = useLoad(api.styles);
  const prompt = useLoad(() => api.prompt(name, style).then((p) => ({ ...p, name, style })), 10_000);
  // biome-ignore lint/correctness/useExhaustiveDependencies: asks again when the series or the kind of story changes
  useEffect(() => {
    void prompt.reload();
  }, [name, style]);
  const drafts = useLoad(api.drafts, 1500);
  const writes = drafts.data?.writer === "ready" || Object.values(drafts.data?.keys ?? {}).some(Boolean);
  const [idea, setIdea] = useState("");

  if (prompt.error) return <Alert color="red">{prompt.error}</Alert>;
  if (!prompt.data) return <Loading page />;
  const noIdea = styles.data?.find((s) => s.id === style)?.surprise ?? "Surprise me.";
  const loading = prompt.data.name !== name || prompt.data.style !== style;
  // A function, so "$" in the idea is kept as typed.
  const text = prompt.data.text.replace("{{idea}}", () => idea.trim() || noIdea);
  return (
    <div className="prompt-page">
      <Stack gap="xl" className="prompt-steps">
        <Stack gap="sm">
          <Title order={2} fz="xl">
            Get a story written
          </Title>
          <Textarea
            label="What should it be about?"
            placeholder={noIdea}
            autosize
            minRows={3}
            value={idea}
            onChange={(e) => setIdea(e.currentTarget.value)}
          />
          <StylePicker label="Kind of story" value={style} styles={styles.data} onChange={setStyle} />
          {series.length ? (
            <Select
              label="Next episode of"
              placeholder="A story of its own"
              clearable
              data={series}
              value={name}
              onChange={setName}
            />
          ) : null}
          {drafts.data ? (
            <WriteForMe
              data={drafts.data}
              idea={idea.trim() || noIdea}
              series={name}
              style={style}
              reload={drafts.reload}
            />
          ) : null}
        </Stack>
        <Stack gap="sm">
          <Title order={2} fz="xl">
            {writes ? "Or use another AI" : "Use an AI chat"}
          </Title>
          <CopyPrompt text={text} loading={loading} />
          <Text size="sm" role="status">
            {name
              ? `The prompt includes the whole latest episode of “${name}”, and keeps its cast, voices and look.`
              : prompt.data.note}
          </Text>
          <Text size="sm">Paste it into Claude, ChatGPT or another AI chat.</Text>
        </Stack>
        <Stack gap="sm">
          <Title order={2} fz="xl">
            Add the answer
          </Title>
          <AddStories label="The AI's answer" placeholder="Paste the whole answer here" />
        </Stack>
      </Stack>
      <div className="prompt-main">
        <DraftList drafts={drafts.data?.drafts ?? []} reload={drafts.reload} />
        <article className="prompt-text" aria-label="The prompt">
          <div className="prompt-copy">
            <CopyPrompt text={text} loading={loading} />
          </div>
          <Typography>
            <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
          </Typography>
        </article>
      </div>
    </div>
  );
}

/** Copies the whole prompt with the idea filled in, ready for any AI chat. */
function CopyPrompt({ text, loading }: { text: string; loading: boolean }) {
  return (
    <CopyButton value={text} timeout={2500}>
      {({ copied, copy }) => (
        <Button
          onClick={copy}
          loading={loading}
          leftSection={copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
        >
          {copied ? "Copied" : "Copy prompt"}
        </Button>
      )}
    </CopyButton>
  );
}
