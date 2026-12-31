import { ActionIcon, Alert, Modal, Stack, Text, Tooltip } from "@mantine/core";
import { IconFileExport } from "@tabler/icons-react";
import type { Exported } from "@vd/db/export";
import { useState } from "react";
import { api } from "./api";
import { Loading } from "./Loading";

const RESULT = {
  added: "New file",
  updated: "Updated",
  unchanged: "Already up to date",
  skipped: "Skipped",
  private: "Private",
};

/** Saves every story as a file in the project. */
export function ExportStories() {
  const [opened, setOpened] = useState(false);
  const [results, setResults] = useState<Exported[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async () => {
    setOpened(true);
    setResults(null);
    setError(null);
    await api.exportAll().then(setResults, (e: Error) => setError(e.message));
  };
  return (
    <>
      <Tooltip label="Export all">
        <ActionIcon variant="default" size={36} aria-label="Export all" onClick={run}>
          <IconFileExport size={18} />
        </ActionIcon>
      </Tooltip>
      <Modal opened={opened} onClose={() => setOpened(false)} title="Export stories" size="lg">
        <Stack>
          <Text size="sm">
            Every story that isn't private is saved in the project's stories folder. Commit those files to keep them in
            git.
          </Text>
          {error ? (
            <Alert color="red">{error}</Alert>
          ) : !results ? (
            <Loading />
          ) : results.length ? null : (
            <Text size="sm">There are no stories to export.</Text>
          )}
          {results?.map((r) => (
            <Alert
              key={r.slug}
              color={
                r.result === "skipped" || (r.result === "private" && r.file)
                  ? "yellow"
                  : r.result === "unchanged" || r.result === "private"
                    ? "gray"
                    : "teal"
              }
              title={r.title}
            >
              {RESULT[r.result]}:{" "}
              {r.result === "skipped"
                ? `${r.why}.`
                : r.result !== "private"
                  ? r.file
                  : r.file
                    ? `left out, but stories/${r.file} still has a copy. Delete that file before you commit.`
                    : "left out."}
            </Alert>
          ))}
        </Stack>
      </Modal>
    </>
  );
}
