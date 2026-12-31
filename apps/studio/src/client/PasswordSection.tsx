import { Alert, Button, Code, Group, PasswordInput, Stack, Text, Title } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { api, showError, useLoad } from "./api";

/** On the Settings page: another password, and logging out. */
export function PasswordSection() {
  const access = useLoad(api.access);
  const [typed, setTyped] = useState("");
  const [chosen, setChosen] = useState("");
  const [wrong, setWrong] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const change = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWrong(null);
    try {
      await api.changePassword(typed, chosen);
      setTyped("");
      setChosen("");
      notifications.show({ message: "Password changed. Everyone else has to log in again." });
    } catch (problem) {
      setWrong((problem as Error).message);
    }
    setBusy(false);
  };
  const logOut = () =>
    api.logOut().then(() => {
      location.hash = "/welcome";
      dispatchEvent(new Event("logged-out"));
    }, showError("Couldn't log out"));
  return (
    <section className="run" id="password">
      <Title order={3} fz="lg" mb="xs">
        Password
      </Title>
      {access.data?.guest ? (
        <Alert color="yellow">
          Guest mode is on, so whoever can open this address can use the studio. To ask for a password, take{" "}
          <Code>GUEST_MODE</Code> out of <Code>.env</Code> and restart the studio.
        </Alert>
      ) : (
        <form onSubmit={change}>
          <Stack gap="sm" maw={420}>
            <Text size="sm">A login lasts 30 days. Changing the password ends all the others.</Text>
            <input type="text" name="username" autoComplete="username" value="studio" readOnly hidden />
            <PasswordInput
              label="Password now"
              autoComplete="current-password"
              value={typed}
              error={wrong}
              onChange={(e) => setTyped(e.currentTarget.value)}
            />
            <PasswordInput
              label="New password"
              description="At least 8 characters."
              autoComplete="new-password"
              value={chosen}
              onChange={(e) => setChosen(e.currentTarget.value)}
            />
            <Group gap="sm">
              <Button type="submit" loading={busy} disabled={!typed || chosen.length < 8}>
                Change password
              </Button>
              <Button variant="default" onClick={logOut}>
                Log out
              </Button>
            </Group>
          </Stack>
        </form>
      )}
    </section>
  );
}
