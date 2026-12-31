import { Select } from "@mantine/core";
import { useEffect, useRef } from "react";
import type { Assets } from "./api";

export const soundName = (file: string) =>
  file
    .replace(/\.\w+$/, "")
    .replace(/[-_]+/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

type Props = {
  sound?: string;
  soundAt?: "start" | "end";
  assets: Assets | null;
  onChange: (change: { sound?: string; soundAt?: "start" | "end" }) => void;
};

/** A scene's sound effect, and when it plays. Choosing one plays it. */
export function SoundPicker({ sound, soundAt, assets, onChange }: Props) {
  const audio = useRef<HTMLAudioElement | null>(null);
  useEffect(() => () => audio.current?.pause(), []);
  const pick = (name: string | null) => {
    onChange({ sound: name ?? undefined, soundAt: name ? soundAt : undefined });
    audio.current?.pause();
    const url = assets?.sfx.find((s) => s.name === name)?.url;
    if (url) {
      audio.current = new Audio(url);
      audio.current.volume = 0.6;
      void audio.current.play().catch(() => {});
    }
  };
  const missing = sound && assets && !assets.sfx.some((s) => s.name === sound);
  return (
    <>
      <Select
        size="xs"
        w={150}
        aria-label="Sound effect"
        placeholder="No sound"
        clearable
        comboboxProps={{ width: "max-content", position: "bottom-start" }}
        error={missing ? "No longer in your library" : undefined}
        value={sound ?? null}
        onChange={pick}
        data={[...new Set([...(assets?.sfx.map((s) => s.name) ?? []), ...(sound ? [sound] : [])])].map((name) => ({
          value: name,
          label: soundName(name),
        }))}
      />
      {sound ? (
        <Select
          size="xs"
          w={150}
          aria-label="When the sound plays"
          allowDeselect={false}
          value={soundAt ?? "start"}
          onChange={(v) => onChange({ soundAt: v === "end" ? "end" : undefined })}
          data={[
            { value: "start", label: "As it starts" },
            { value: "end", label: "After it's said" },
          ]}
        />
      ) : null}
    </>
  );
}
