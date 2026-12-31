import { Alert, AppShell, Badge, Group, Tabs, Text } from "@mantine/core";
import { useSyncExternalStore } from "react";
import { api, useLoad } from "./api";
import { Library } from "./Library";
import { Prompt } from "./Prompt";
import { Requests } from "./Requests";
import { Sagas } from "./Sagas";
import { SettingsPage } from "./Settings";
import { Stories } from "./Stories";
import { Videos } from "./Videos";

const subscribe = (f: () => void) => {
  addEventListener("hashchange", f);
  return () => removeEventListener("hashchange", f);
};

/** Everything behind the login. */
export default function Studio() {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [page = "stories", id] = hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  const { data: health, error } = useLoad(api.health, 5000);
  const runs = useLoad(api.runs, 2000);
  const busy = runs.data?.filter((r) => r.state === "working" || r.state === "queued").length ?? 0;
  const problem =
    error ??
    (!health
      ? null
      : !health.queue
        ? "The job queue isn't answering, so no videos can be made. Check that Docker is running."
        : !health.worker
          ? "Nothing is working through the queue. If this doesn't clear in a few seconds, restart the studio."
          : null);
  return (
    <AppShell header={{ height: 60 }} padding="lg">
      <AppShell.Header className="top">
        <Group h="100%" px={{ base: "xs", sm: "lg" }} gap="xl" wrap="nowrap">
          <Text component="a" href="#/welcome" className="brand" visibleFrom="sm">
            Story studio
          </Text>
          <Tabs
            className="top-tabs"
            value={page}
            onChange={(v) => {
              location.hash = `/${v}`;
            }}
            variant="pills"
          >
            <Tabs.List>
              <Tabs.Tab value="stories">Stories</Tabs.Tab>
              <Tabs.Tab
                value="videos"
                rightSection={
                  busy ? (
                    <Badge size="sm" className="busy" circle>
                      {busy}
                    </Badge>
                  ) : null
                }
              >
                Videos
              </Tabs.Tab>
              <Tabs.Tab value="library">Library</Tabs.Tab>
              <Tabs.Tab value="prompt">Prompt</Tabs.Tab>
              <Tabs.Tab value="requests">Requests</Tabs.Tab>
              <Tabs.Tab value="sagas">Sagas</Tabs.Tab>
              <Tabs.Tab value="settings">Settings</Tabs.Tab>
            </Tabs.List>
          </Tabs>
        </Group>
      </AppShell.Header>
      <AppShell.Main>
        {problem ? (
          <Alert color="red" mb="md">
            {problem}
          </Alert>
        ) : null}
        {page === "videos" ? (
          <Videos runs={runs} />
        ) : page === "library" ? (
          <Library />
        ) : page === "prompt" ? (
          <Prompt />
        ) : page === "requests" ? (
          <Requests />
        ) : page === "sagas" ? (
          <Sagas />
        ) : page === "settings" ? (
          <SettingsPage />
        ) : (
          <Stories slug={id ? decodeURIComponent(id) : null} health={health} runs={runs} />
        )}
      </AppShell.Main>
    </AppShell>
  );
}
