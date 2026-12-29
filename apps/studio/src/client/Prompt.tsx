import { Alert, Button, CopyButton, Loader, Stack, Text, Textarea, Title, Typography } from "@mantine/core";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AddStories } from "./AddStories";
import { api, useLoad } from "./api";

const NO_IDEA = "Surprise me. Pick a strange, original idea set in space.";

export function Prompt() {
  const prompt = useLoad(api.prompt, 10_000);
  const [idea, setIdea] = useState("");

  if (prompt.error) return <Alert color="red">{prompt.error}</Alert>;
  if (!prompt.data) return <Loader />;
  // A function, so "$" in the idea is kept as typed.
  const text = prompt.data.text.replace("{{idea}}", () => idea.trim() || NO_IDEA);
  return (
    <div className="prompt-page">
      <Stack gap="xl" className="prompt-steps">
        <Stack gap="sm">
          <Title order={2} fz="xl">Get a story written</Title>
          <Textarea label="What should it be about?" placeholder={NO_IDEA} autosize minRows={3} value={idea} onChange={(e) => setIdea(e.currentTarget.value)} />
          <CopyPrompt text={text} />
          <Text size="sm" role="status">{prompt.data.note}</Text>
          <Text size="sm">Paste it into Claude, ChatGPT or another AI chat.</Text>
        </Stack>
        <Stack gap="sm">
          <Title order={2} fz="xl">Add the answer</Title>
          <AddStories label="The AI's answer" placeholder="Paste the whole answer here" />
        </Stack>
      </Stack>
      <article className="prompt-text" aria-label="The prompt">
        <div className="prompt-copy"><CopyPrompt text={text} /></div>
        <Typography><Markdown remarkPlugins={[remarkGfm]}>{text}</Markdown></Typography>
      </article>
    </div>
  );
}

/** Copies the whole prompt with the idea filled in, ready for any AI chat. */
function CopyPrompt({ text }: { text: string }) {
  return (
    <CopyButton value={text} timeout={2500}>
      {({ copied, copy }) => <Button onClick={copy} leftSection={copied ? <IconCheck size={16} /> : <IconCopy size={16} />}>{copied ? "Copied" : "Copy prompt"}</Button>}
    </CopyButton>
  );
}
