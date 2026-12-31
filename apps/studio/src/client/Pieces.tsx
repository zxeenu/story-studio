/** Small parts that several pages share. */
import { ActionIcon, Anchor, Group, Pagination, Popover, Text, TextInput } from "@mantine/core";
import { IconPlayerPlayFilled, IconPlayerStopFilled, IconSearch } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { showError } from "./api";

/** The one sound that is playing, so starting another stops it. */
let playing: { audio: HTMLAudioElement; stopped: () => void } | null = null;
const stop = () => {
  playing?.audio.pause();
  playing?.stopped();
  playing = null;
};

export function PlayButton({ src, name }: { src: string; name: string }) {
  const [on, setOn] = useState(false);
  const own = useRef<HTMLAudioElement | null>(null);
  useEffect(
    () => () => {
      if (own.current && playing?.audio === own.current) stop();
    },
    [],
  );
  const toggle = () => {
    const wasOn = on;
    stop();
    if (wasOn) return;
    const audio = new Audio(src);
    own.current = audio;
    playing = { audio, stopped: () => setOn(false) };
    audio.onended = stop;
    setOn(true);
    audio.play().catch((e: Error) => {
      // Stopping it before it has loaded ends up here too.
      if (playing?.audio !== audio) return;
      stop();
      showError("Couldn't play it")(e);
    });
  };
  return (
    <ActionIcon
      variant={on ? "filled" : "light"}
      radius="xl"
      size={36}
      aria-label={on ? `Stop ${name}` : `Play ${name}`}
      onClick={toggle}
    >
      {on ? <IconPlayerStopFilled size={16} /> : <IconPlayerPlayFilled size={16} />}
    </ActionIcon>
  );
}

/** "Used in 17 stories", with their names behind it. */
export function UsedBy({ titles }: { titles: string[] }) {
  if (!titles.length) return <>not used</>;
  return (
    <Popover width={280} withArrow shadow="md">
      <Popover.Target>
        <Anchor component="button" type="button" inherit underline="always">
          used in {titles.length === 1 ? "1 story" : `${titles.length} stories`}
        </Anchor>
      </Popover.Target>
      <Popover.Dropdown mah={260} style={{ overflowY: "auto" }}>
        {[...new Set(titles)].map((t) => (
          <Text key={t} size="sm">
            {t}
          </Text>
        ))}
      </Popover.Dropdown>
    </Popover>
  );
}

type ListOptions<T> = {
  size: number;
  /** What can be searched for in each one. */
  text: (item: T) => string;
  /** For people who can't see the field, such as "Search videos". */
  label: string;
  placeholder: string;
  /** Another choice made on the page. Changing it starts again at the first page. */
  filter?: string;
};
/**
 * A long list, one page at a time, with a search over all of it. `top` goes on what holds the list, `search` above it
 * and `pages` below it. A list that fits on one page gets neither.
 */
export function useLongList<T>(all: T[], { size, text, label, placeholder, filter = "" }: ListOptions<T>) {
  const [query, setQuery] = useState("");
  const [at, setAt] = useState({ filter, page: 1 });
  const top = useRef<HTMLDivElement>(null);
  // Every word has to be in there, in any order.
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length
    ? all.filter((item) => {
        const inside = text(item).toLowerCase();
        return words.every((w) => inside.includes(w));
      })
    : all;
  const count = Math.max(1, Math.ceil(found.length / size));
  // The list can get shorter while someone is on its last page.
  const page = Math.min(at.filter === filter ? at.page : 1, count);
  const from = (page - 1) * size;
  const go = (next: number) => {
    setAt({ filter, page: next });
    // Only when its start has scrolled out of sight.
    if (top.current && top.current.getBoundingClientRect().top < 60) top.current.scrollIntoView();
  };
  const search =
    all.length > size || query ? (
      <>
        <TextInput
          type="search"
          aria-label={label}
          placeholder={placeholder}
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={(e) => {
            setQuery(e.currentTarget.value);
            setAt({ filter, page: 1 });
          }}
          className="search"
        />
        {!found.length && all.length ? <Text role="status">Nothing matches “{query.trim()}”.</Text> : null}
      </>
    ) : null;
  const pages =
    count > 1 ? (
      <Group justify="space-between" mt="lg" gap="sm">
        <Pagination
          total={count}
          value={page}
          onChange={go}
          size="sm"
          getControlProps={(control) => ({ "aria-label": control === "next" ? "Next page" : "Previous page" })}
        />
        <Text size="sm" c="dimmed" role="status">
          {from + 1} to {Math.min(from + size, found.length)} of {found.length}
        </Text>
      </Group>
    ) : null;
  return { shown: found.slice(from, from + size), search, pages, top };
}
