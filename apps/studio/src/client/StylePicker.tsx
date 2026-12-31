import { Select, Text } from "@mantine/core";
import type { StyleInfo } from "./api";

/** Chooses a kind of story. The list explains each one, and the chosen one's explanation stays in view. */
export function StylePicker({
  label,
  value,
  styles,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  styles: StyleInfo[] | null;
  disabled?: boolean;
  onChange: (id: string) => void;
}) {
  const about = (id: string) => styles?.find((s) => s.id === id)?.description;
  return (
    <Select
      label={label}
      description={about(value)}
      inputWrapperOrder={["label", "input", "description"]}
      allowDeselect={false}
      maxDropdownHeight={620}
      disabled={disabled || !styles}
      data={(styles ?? []).map((s) => ({ value: s.id, label: s.name }))}
      value={value}
      onChange={(id) => id && onChange(id)}
      renderOption={({ option }) => (
        <div>
          <Text size="sm" fw={600}>
            {option.label}
          </Text>
          <Text size="xs">{about(option.value)}</Text>
        </div>
      )}
    />
  );
}
