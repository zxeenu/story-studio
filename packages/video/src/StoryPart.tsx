import "@fontsource/montserrat/800.css";
import { AbsoluteFill, Audio, interpolate, Sequence, spring, useCurrentFrame } from "remotion";
import { Background } from "./Background";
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

const Captions = ({ words, hideAt }: { words: W[]; hideAt: number }) => {
  const frame = useCurrentFrame();
  const t = frame / FPS;
  const groups = group(words);
  const at = groups.findLastIndex((g) => g[0]!.start <= t);
  const line = groups[at];
  // Linger through short pauses, but clear the screen for long ones.
  if (!line || t > line.at(-1)!.end + 0.8 || t >= hideAt) return null;
  const pop = spring({ frame: frame - f(line[0]!.start), fps: FPS, config: { damping: 14, stiffness: 220 } });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: "0 150px 160px" }}>
      <div
        style={{
          ...font,
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "center",
          gap: "4px 26px",
          fontSize: 94,
          lineHeight: 1.12,
          transform: `scale(${0.85 + pop * 0.15})`,
          textShadow: "0 0 26px rgba(0,0,0,.9), 0 6px 10px rgba(0,0,0,.8)",
          WebkitTextStroke: "10px rgba(0,0,0,.75)",
          paintOrder: "stroke fill",
        }}
      >
        {line.map((w) => {
          const active = t >= w.start;
          return (
            <span key={w.start} style={{ color: w.emphasis ? "#ff5470" : "#ffe14d", opacity: active ? 1 : 0.55, filter: active ? undefined : "saturate(0) brightness(1.6)" }}>
              {w.text}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** What this is and which part, just under TikTok's own top bar for the whole video. */
const Header = ({ title, part, total }: { title: string; part: number; total: number }) => (
  <>
    {/* Keeps the text readable over bright footage. */}
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 460, background: "linear-gradient(rgba(0,0,0,.6), rgba(0,0,0,.42) 55%, transparent)" }} />
    <div style={{ ...font, position: "absolute", top: 164, left: 110, right: 110, textAlign: "center", textShadow: "0 3px 14px rgba(0,0,0,.85)" }}>
      <div style={{ fontSize: title.length > 60 ? 42 : title.length > 28 ? 52 : 62, lineHeight: 1.16, textWrap: "balance", overflowWrap: "anywhere" }}>{title}</div>
      {total > 1 ? <div style={{ fontSize: 42, marginTop: 14, color: "#ffe14d" }}>Part {part} of {total}</div> : null}
    </div>
  </>
);

const NextCard = ({ next }: { next: number }) => {
  const frame = useCurrentFrame();
  const pop = spring({ frame, fps: FPS, config: { damping: 13 } });
  return (
    <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", paddingBottom: 160, background: `rgba(0,0,0,${pop * 0.6})` }}>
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
    return level * (p.musicLevel ?? 1) * interpolate(t, [0, 0.4, p.duration - 0.6, p.duration], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  };
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      {p.scenes.map((s) => (
        <Sequence key={s.start} from={f(s.start)} durationInFrames={Math.max(1, f(s.end) - f(s.start))}>
          <Background name={s.background} />
        </Sequence>
      ))}
      {p.speech.map((c) => (
        <Sequence key={c.from} from={f(c.from)} durationInFrames={f(c.duration)}>
          <Audio src={mediaUrl(c.src)} trimBefore={f(c.trim)} volume={c.volume ?? 1} />
        </Sequence>
      ))}
      {p.music ? <Audio loop src={mediaUrl(p.music)} volume={musicVolume} loopVolumeCurveBehavior="extend" /> : null}
      <Captions words={p.words} hideAt={p.cardAt ?? Infinity} />
      {p.title ? <Header title={p.title} part={p.part} total={p.total} /> : null}
      {p.cardAt !== null ? (
        <Sequence from={f(p.cardAt)}>
          <NextCard next={p.part + 1} />
        </Sequence>
      ) : null}
      {p.showSafeZones ? <SafeZones /> : null}
    </AbsoluteFill>
  );
};
