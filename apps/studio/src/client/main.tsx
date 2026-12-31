import "@fontsource-variable/bricolage-grotesque";
import "@mantine/core/styles.css";
import "@mantine/notifications/styles.css";
import "./studio.css";
import { createTheme, MantineProvider, Modal, type MantineColorsTuple } from "@mantine/core";
import { ModalsProvider } from "@mantine/modals";
import { Notifications } from "@mantine/notifications";
import { lazy, Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import type { Access } from "../auth";
import { api } from "./api";
import { Loading } from "./Loading";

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

// Apart, because most visitors only need one of them.
const Studio = lazy(() => import("./Studio"));
const Landing = lazy(() => import("./Landing"));

const subscribe = (f: () => void) => {
  addEventListener("hashchange", f);
  return () => removeEventListener("hashchange", f);
};

/** The public page, or the studio for someone who has logged in. */
function Door() {
  const [access, setAccess] = useState<Access | null>(null);
  const [error, setError] = useState<string | null>(null);
  const welcome = useSyncExternalStore(subscribe, () => location.hash === "#/welcome");
  const look = useCallback(
    () =>
      api.access().then(
        (now) => {
          setAccess(now);
          setError(null);
        },
        (e: Error) => setError(e.message),
      ),
    [],
  );
  useEffect(() => {
    void look();
    addEventListener("logged-out", look);
    return () => removeEventListener("logged-out", look);
  }, [look]);
  // It may only be starting.
  useEffect(() => {
    if (!error) return;
    const timer = setInterval(look, 3000);
    return () => clearInterval(timer);
  }, [error, look]);
  if (!access && !error) return <Loading page />;
  return (
    <Suspense fallback={<Loading page />}>
      {access?.state === "in" && !welcome ? <Studio /> : <Landing access={access} error={error} onEnter={look} />}
    </Suspense>
  );
}

createRoot(document.getElementById("root")!).render(
  <MantineProvider theme={theme} forceColorScheme="light">
    <ModalsProvider>
      <Notifications position="bottom-left" />
      <Door />
    </ModalsProvider>
  </MantineProvider>,
);
