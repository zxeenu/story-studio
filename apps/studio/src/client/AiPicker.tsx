import { Alert, Select, Stack, Text } from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { AI_IDS, AIS, type AiId, aiSchema } from "@vd/core";
import type { Drafts } from "./api";

/** The AI chosen on the Prompt page. It also describes pictures in the editor. */
export function useAi() {
  const [saved, setAi] = useLocalStorage<AiId>({
    key: "story-ai",
    defaultValue: "local",
    getInitialValueInEffect: false,
  });
  return [aiSchema.safeParse(saved).data ?? "local", setAi] as const;
}

/** Whether an AI on the internet can be used. Never true for the one on this computer. */
export function hasKey(ai: AiId, data: Drafts | null) {
  const { maker } = AIS[ai];
  return maker !== null && !!data?.keys[maker];
}

type Props = {
  value: AiId;
  data: Drafts | null;
  disabled?: boolean;
  /** What it gets was written by other people. */
  forChat?: boolean;
  onChange: (ai: AiId) => void;
};
/** Which AI writes, what it costs, and whether it can be used right now. */
export function AiPicker({ value, data, disabled, forChat, onChange }: Props) {
  const { maker, about } = AIS[value];
  const missing = data ? [...new Set(AI_IDS.flatMap((id) => (hasKey(id, data) ? [] : (AIS[id].key ?? []))))] : [];
  const trouble = maker && data?.troubles[maker];
  return (
    <Stack gap="xs">
      <Select
        label="Written by"
        allowDeselect={false}
        disabled={disabled}
        data={AI_IDS.map((id) => ({
          value: id,
          label: AIS[id].name,
          disabled: id !== "local" && id !== value && !hasKey(id, data),
        }))}
        value={value}
        onChange={(v) => v && onChange(v as AiId)}
        renderOption={({ option }) => (
          <div>
            <Text size="sm">{option.label}</Text>
            <Text size="xs" c="dimmed">
              {AIS[option.value as AiId].about}
            </Text>
          </div>
        )}
      />
      <Text size="xs" c="dimmed">
        {about}
        {maker ? " If it can't be used, the story writer on this computer takes over." : null}
        {missing.length ? ` For more choices, put ${missing.join(" or ")} in .env and restart the studio.` : null}
      </Text>
      {forChat && maker === "gemini" ? (
        <Alert color="yellow">
          Requests can have your friends' names in them, and Google asks people not to send personal information to its
          free plan. Another writer is a better choice here.
        </Alert>
      ) : null}
      {trouble ? <Alert color="yellow">{trouble}</Alert> : null}
    </Stack>
  );
}
