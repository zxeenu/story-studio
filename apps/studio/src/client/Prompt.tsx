import { Alert, Button, CopyButton, Group, Loader, Stack, Text, Textarea, Title, Typography } from "@mantine/core";
import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { api, useLoad } from "./api";

const NO_IDEA = "Surprise me. Pick a strange, original idea set in space.";
const RESULT = { added: "added", "new version": "saved as a new version", unchanged: "is already in the studio" };

export function Prompt() {
  const prompt = useLoad(api.prompt);
  const [idea, setIdea] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState<Awaited<ReturnType<typeof api.ingest>>>([]);

  if (prompt.error) return <Alert color="red">{prompt.error}</Alert>;
  if (!prompt.data) return <Loader />;
  // A function, so "$" in the idea is kept as typed.
  const text = prompt.data.text.replace("{{idea}}", () => idea.trim() || NO_IDEA);
  const add = async () => {
    setBusy(true);
    setError(null);
    setAdded([]);
    await api.ingest(answer).then((r) => { setAdded(r); setAnswer(""); }, (e: Error) => setError(e.message));
    setBusy(false);
  };
  return (
    <div className="prompt-page">
      <Stack gap="xl" className="prompt-steps">
        <Stack gap="sm">
          <Title order={2} fz="xl">Get a story written</Title>
          <Textarea label="What should it be about?" placeholder={NO_IDEA} autosize minRows={3} value={idea} onChange={(e) => setIdea(e.currentTarget.value)} />
          <CopyButton value={text} timeout={2500}>
            {({ copied, copy }) => <Button onClick={copy}>{copied ? "Copied" : "Copy prompt"}</Button>}
          </CopyButton>
          <Text size="sm">Paste it into Claude, ChatGPT or another AI chat.</Text>
        </Stack>
        <Stack gap="sm">
          <Title order={2} fz="xl">Add the answer</Title>
          <Textarea aria-label="The AI's answer" placeholder="Paste the whole answer here" autosize minRows={6} maxRows={16} value={answer} onChange={(e) => setAnswer(e.currentTarget.value)} />
          <Button onClick={add} loading={busy} disabled={!answer.trim()}>Add story</Button>
          {error ? <Alert color="red" style={{ whiteSpace: "pre-wrap" }}>{error}</Alert> : null}
          {added.map((s) => (
            <Alert key={s.slug} color="teal">
              <Group justify="space-between">
                <Text size="sm">“{s.title}” {RESULT[s.result]}.</Text>
                <Button component="a" size="xs" href={`#/stories/${encodeURIComponent(s.slug)}`}>Open story</Button>
              </Group>
            </Alert>
          ))}
        </Stack>
      </Stack>
      <article className="prompt-text" aria-label="The prompt">
        <Typography><Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown></Typography>
      </article>
    </div>
  );
}
