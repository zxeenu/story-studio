import "@fontsource/montserrat/800.css";
import type { CaptionStyle } from "@vd/core";
import { AbsoluteFill, Audio, interpolate, Sequence, spring, useCurrentFrame } from "remotion";
import { Background, Picture, PICTURE_FADE } from "./Background";
import { mediaUrl } from "./media";
import { FPS, type PartProps } from "./types";

const f = (seconds: number) => Math.round(seconds * FPS);
const font = { fontFamily: "Montserrat", fontWeight: 800, color: "white" } as const;

type W = PartProps["words"][number];

/** Short caption groups that never run across the end of a phrase. */
function group(words: W[]): W[][] {
  const groups: W[][] = [];
  let line: W[] = [];
  words.forEach((w, i) => {
    line.push(w);
    const next = words[i + 1];
    const letters = line.reduce((n, x) => n + x.text.length, 0);
    if (!next || /[.,!?;:—…]["”']?$/.test(w.text) || line.length === 3 || letters + next.text.length > 18) {
      groups.push(line);
      line = [];
    }
  });
  return groups;
}

type Look = {
  size: number;
  gap: string;
  line: React.CSSProperties;
  /** `now` is the word being said, `said` any word up to it. */
  word: (w: W, said: boolean, now: boolean) => React.CSSProperties;
};
const outline = {
  textShadow: "0 0 26px rgba(0,0,0,.9), 0 6px 10px rgba(0,0,0,.8)",
  WebkitTextStroke: "10px rgba(0,0,0,.75)",
  paintOrder: "stroke fill",
} as const;
const LOOKS: Record<CaptionStyle, Look> = {
  classic: {
    size: 94,
    gap: "4px 26px",
    line: outline,
    word: (w, said) => ({
      color: w.emphasis ? "#ff5470" : "#ffe14d",
      opacity: said ? 1 : 0.55,
      filter: said ? undefined : "saturate(0) brightness(1.6)",
    }),
  },
  // Every word has the same padding, so nothing moves when the box does.
  box: {
    size: 86,
    gap: "10px 6px",
    line: { textShadow: "0 4px 14px rgba(0,0,0,.85)" },
    word: (w, _, now) => ({
      padding: "2px 18px 6px",
      borderRadius: 18,
      background: now ? (w.emphasis ? "#d4234f" : "#3049ac") : "transparent",
      color: w.emphasis && !now ? "#ff5470" : "white",
    }),
  },
  single: { size: 150, gap: "0", line: outline, word: (w) => ({ color: w.emphasis ? "#ff5470" : "white" }) },
  clean: {
    size: 72,
    gap: "2px 18px",
    line: { textShadow: "0 2px 16px rgba(0,0,0,.9), 0 0 4px rgba(0,0,0,.6)" },
    word: (w) => ({ color: w.emphasis ? "#ff8095" : "white" }),
  },
};

type CaptionsProps = { words: W[]; hideAt: number; look: CaptionStyle; low?: boolean };
const Captions = ({ words, hideAt, look, low }: CaptionsProps) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const groups = look === "single" ? words.map((w) => [w]) : group(words);
  const at = groups.findLastIndex((g) => g[0]!.start <= t);
  const line = groups[at];
  // Linger through short pauses, but clear the screen for long ones.
  if (!line || t > line.at(-1)!.end + 0.8 || t >= hideAt) return null;
  const pop =
    look === "clean"
      ? 1
      : spring({ frame: frame - f(line[0]!.start), fps: FPS, config: { damping: 14, stiffness: 220 } });
  const { size, gap, line: style, word } = LOOKS[look];
  // Shrink rather than run off the screen; a letter is about 0.68 of the size.
  const longest = Math.max(...line.map((w) => w.text.length));
  const now = line.findLastIndex((w) => t >= w.start);
  return (
    <AbsoluteFill
      style={{
        justifyContent: low ? "flex-end" : "center",
        alignItems: "center",
        padding: low ? "0 150px 450px" : "0 150px 160px",
      }}
    >
      <div
        style={{
          ...font,
          ...style,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap,
          fontSize: Math.min(size, 780 / (longest * 0.68)),
          lineHeight: 1.12,
          transform: `scale(${0.85 + pop * 0.15})`,
        }}
      >
        {line.map((w, i) => (
          <span key={w.start} style={word(w, i <= now, i === now)}>
            {w.text}
          </span>
        ))}
      </div>
    </AbsoluteFill>
  );
};

/** What this is and which part, just under TikTok's own top bar for the whole video. */
const Header = ({ title, part, total, episode }: { title: string; part: number; total: number; episode?: number }) => (
  <>
    {/* Keeps the text readable over bright footage. */}
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 460,
        background: "linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,.42) 55%, transparent)",
      }}
    />
    <div
      style={{
        ...font,
        position: "absolute",
        top: 164,
        left: 110,
        right: 110,
        textAlign: "center",
        textShadow: "0 3px 14px rgba(0,0,0,.85)",
      }}
    >
      <div
        style={{
          fontSize: title.length > 60 ? 42 : title.length > 28 ? 52 : 62,
          lineHeight: 1.16,
          textWrap: "balance",
          overflowWrap: "anywhere",
        }}
      >
        {title}
      </div>
      {total > 1 || episode ? (
        <div style={{ fontSize: 42, marginTop: 14, color: "#ffe14d" }}>
          {[episode ? `Episode ${episode}` : "", total > 1 ? `Part ${part} of ${total}` : ""]
            .filter(Boolean)
            .join(", ")}
        </div>
      ) : null}
    </div>
  </>
);

const NextCard = ({ next }: { next: number }) => {
  const frame = useCurrentFrame();
  const pop = spring({ frame, fps: FPS, config: { damping: 13 } });
  return (
    <AbsoluteFill
      style={{
        justifyContent: "center",
        alignItems: "center",
        paddingBottom: 160,
        background: `rgba(0,0,0,${pop * 0.6})`,
      }}
    >
      <div style={{ ...font, fontSize: 130, transform: `scale(${pop})` }}>PART {next} →</div>
    </AbsoluteFill>
  );
};

/** Approximate areas covered by TikTok's own interface. */
const SafeZones = () => {
  const zone = { position: "absolute", background: "rgba(255,0,60,.3)" } as const;
  return (
    <AbsoluteFill>
      <div style={{ ...zone, top: 0, left: 0, right: 0, height: 130 }} />
      <div style={{ ...zone, bottom: 0, left: 0, right: 0, height: 400 }} />
      <div style={{ ...zone, bottom: 400, right: 0, width: 140, height: 800 }} />
    </AbsoluteFill>
  );
};

export const StoryPart = (p: PartProps) => {
  const musicVolume = (frame: number) => {
    const t = frame / FPS;
    // Seconds to the nearest speech: low under the voice, rising in the pauses.
    const gap = p.words.reduce((m, w) => Math.min(m, Math.max(w.start - t, t - w.end, 0)), Infinity);
    const level = interpolate(gap, [0.1, 0.7], [0.12, 0.4], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
    return (
      level *
      (p.musicLevel ?? 1) *
      interpolate(t, [0, 0.4, p.duration - 0.6, p.duration], [0, 1, 1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    );
  };
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {p.scenes.map((s, i) => {
        // Stays under the next picture while that one fades in.
        const under = p.scenes[i + 1]?.move === undefined ? 0 : PICTURE_FADE;
        return (
          <Sequence key={s.start} from={f(s.start)} durationInFrames={Math.max(1, f(s.end + under) - f(s.start))}>
            {s.move === undefined ? (
              <Background name={s.background} />
            ) : (
              <Picture src={s.background} move={s.move} seconds={s.end + under - s.start} fade={i > 0} />
            )}
          </Sequence>
        );
      })}
      {p.speech.map((c) => (
        <Sequence key={c.from} from={f(c.from)} durationInFrames={f(c.duration)}>
          <Audio src={mediaUrl(c.src)} trimBefore={f(c.trim)} volume={c.volume ?? 1} />
        </Sequence>
      ))}
      {p.sounds?.map((c, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two sounds can start together, and the list never changes
        <Sequence key={i} from={f(c.from)} durationInFrames={Math.max(1, f(c.duration))}>
          <Audio src={mediaUrl(c.src)} volume={c.volume} />
        </Sequence>
      ))}
      {p.music ? <Audio loop src={mediaUrl(p.music)} volume={musicVolume} loopVolumeCurveBehavior="extend" /> : null}
      <Captions words={p.words} hideAt={p.cardAt ?? Infinity} look={p.captions ?? "classic"} low={p.captionsLow} />
      {p.title ? <Header title={p.title} part={p.part} total={p.total} episode={p.episode} /> : null}
      {p.cardAt !== null ? (
        <Sequence from={f(p.cardAt)}>
          <NextCard next={p.part + 1} />
        </Sequence>
      ) : null}
      {p.showSafeZones ? <SafeZones /> : null}
    </AbsoluteFill>
  );
};
