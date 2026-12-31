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

type Props = { value: AiId; data: Drafts | null; disabled?: boolean; onChange: (ai: AiId) => void };
/** Which AI writes, what it costs, and whether it can be used right now. */
export function AiPicker({ value, data, disabled, onChange }: Props) {
  const paid = value !== "local";
  return (
    <Stack gap="xs">
      <Select
        label="Written by"
        allowDeselect={false}
        disabled={disabled}
        data={AI_IDS.map((id) => ({
          value: id,
          label: AIS[id].name,
          disabled: id !== "local" && id !== value && !data?.claude,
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
        {paid
          ? "Paid from your Anthropic credits. If it can't be used, such as when credits run out, the story writer on this computer takes over."
          : data?.claude === false
            ? "To choose Claude, put ANTHROPIC_API_KEY in .env and restart the studio."
            : AIS.local.about}
      </Text>
      {paid && data?.trouble ? <Alert color="yellow">{data.trouble}</Alert> : null}
    </Stack>
  );
}
