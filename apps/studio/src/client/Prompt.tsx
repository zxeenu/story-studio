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
  const [reading, setReading] = useState(false);

  if (prompt.error) return <Alert color="red">{prompt.error}</Alert>;
  if (!prompt.data) return <Loading page />;
  const noIdea = styles.data?.find((s) => s.id === style)?.surprise ?? "Surprise me.";
  const loading = prompt.data.name !== name || prompt.data.style !== style;
  // A function, so "$" in the idea is kept as typed.
  const text = prompt.data.text.replace("{{idea}}", () => idea.trim() || noIdea);
  return (
    <div className="prompt-page">
      <Stack gap="sm" className="prompt-idea">
        <Title order={2} fz={28}>
          What should it be about?
        </Title>
        <Textarea
          aria-label="What should it be about?"
          size="md"
          placeholder={noIdea}
          autosize
          minRows={4}
          value={idea}
          onChange={(e) => setIdea(e.currentTarget.value)}
        />
        <div className="two">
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
        </div>
        {drafts.data ? (
          <WriteForMe
            data={drafts.data}
            idea={idea.trim() || noIdea}
            series={name}
            style={style}
            reload={drafts.reload}
          />
        ) : null}
        <DraftList drafts={drafts.data?.drafts ?? []} reload={drafts.reload} />
      </Stack>
      <Stack gap="sm" className="run prompt-other">
        <Title order={2} fz="lg">
          {writes ? "Or use another AI" : "Use an AI chat"}
        </Title>
        <Text size="sm">
          Copy the prompt with your idea in it, and paste it into Claude, ChatGPT or another AI chat.
        </Text>
        <CopyPrompt text={text} loading={loading} />
        <Text size="sm" c="dimmed" role="status">
          {name
            ? `The prompt includes the whole latest episode of “${name}”, and keeps its cast, voices and look.`
            : prompt.data.note}
        </Text>
        <Title order={3} fz="md" mt="sm">
          Then add its answer
        </Title>
        <AddStories label="The AI's answer" placeholder="Paste the whole answer here" />
      </Stack>
      <section className="prompt-whole">
        <Button variant="subtle" aria-expanded={reading} onClick={() => setReading(!reading)}>
          {reading ? "Hide the prompt" : "Read the whole prompt"}
        </Button>
        {reading ? (
          <article className="prompt-text" aria-label="The prompt">
            <Typography>
              <Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown>
            </Typography>
          </article>
        ) : null}
      </section>
    </div>
  );
}

/** Copies the whole prompt with the idea filled in, ready for any AI chat. */
function CopyPrompt({ text, loading }: { text: string; loading: boolean }) {
  return (
    <CopyButton value={text} timeout={2500}>
      {({ copied, copy }) => (
        <Button
          variant="default"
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
