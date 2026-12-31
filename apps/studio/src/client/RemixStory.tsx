import { Alert, Button, Modal, Stack, Text } from "@mantine/core";
import { useState } from "react";
import { AiPicker, hasKey, useAi } from "./AiPicker";
import { api, showError, useLoad } from "./api";
import { StylePicker } from "./StylePicker";

/** Has one story written again as another kind. */
export function RemixStory({
  slug,
  before,
  onClose,
}: {
  slug: string;
  /** Saves what is still being typed. */
  before: () => Promise<void>;
  onClose: () => void;
}) {
  const styles = useLoad(api.styles);
  const drafts = useLoad(api.drafts);
  const [style, setStyle] = useState("absurd");
  const [ai, setAi] = useAi();
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      await before();
      await api.remixStory(slug, style, ai);
      location.hash = "/prompt";
    } catch (e) {
      showError("Couldn't start the remix")(e as Error);
      setBusy(false);
    }
  };
  const ready = !drafts.data || drafts.data.writer === "ready" || hasKey(ai, drafts.data);
  return (
    <Modal opened onClose={onClose} title="Remix this story">
      <Stack gap="md">
        <Text size="sm">
          It's told again as another kind of story, with the same people, voices and look. You read it on the Prompt
          page first. If you keep it, it becomes the next version of this story, and you can always switch back.
        </Text>
        <StylePicker label="Turn it into" value={style} styles={styles.data} onChange={setStyle} />
        {drafts.data ? <AiPicker value={ai} data={drafts.data} onChange={setAi} /> : null}
        {ready ? null : <Alert color="yellow">This writer isn't ready. The Prompt page says what it needs.</Alert>}
        <Button onClick={start} loading={busy} disabled={!ready} style={{ alignSelf: "start" }}>
          Write the remix
        </Button>
      </Stack>
    </Modal>
  );
}
