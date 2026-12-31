import "@fontsource-variable/bricolage-grotesque";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./studio.css";
import {
  Alert,
  AppShell,
  Badge,
  createTheme,
  Group,
  MantineProvider,
  Modal,
  Tabs,
  Text,
  type MantineColorsTuple,
} from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { api, useLoad } from "./api";
import { Library } from "./Library";
import { Prompt } from "./Prompt";
import { Requests } from "./Requests";
import { SettingsPage } from "./Settings";
import { Stories } from "./Stories";
import { Videos } from "./Videos";

const night: MantineColorsTuple = [
  "#edf0fb",
  "#d7ddf0",
  "#abb7e0",
  "#7c8fd1",
  "#566dc4",
  "#3f58bd",
  "#3049ac",
  "#253b8f",
  "#1c2f6b",
  "#121f4a",
];
const theme = createTheme({
  primaryColor: "night",
  primaryShade: 7,
  colors: { night },
  fontFamily: "'Bricolage Grotesque Variable', system-ui, sans-serif",
  headings: { fontFamily: "'Bricolage Grotesque Variable', system-ui, sans-serif", fontWeight: "650" },
  defaultRadius: "md",
  components: { Modal: Modal.extend({ defaultProps: { centered: true } }) },
});

const subscribe = (f: () => void) => {
  addEventListener("hashchange", f);
  return () => removeEventListener("hashchange", f);
};

function App() {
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
          <Text className="brand" visibleFrom="sm">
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
        ) : page === "settings" ? (
          <SettingsPage />
        ) : (
          <Stories slug={id ? decodeURIComponent(id) : null} health={health} runs={runs} />
        )}
      </AppShell.Main>
    </AppShell>
  );
}

createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="light">
    <ModalsProvider>
      <Notifications position="bottom-left" />
      <App />
    </ModalsProvider>
  </MantineProvider>,
);
