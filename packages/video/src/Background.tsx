import { useLayoutEffect, useRef } from "react";
import {
  AbsoluteFill,
  getRemotionEnvironment,
  Img,
  interpolate,
  Loop,
  OffthreadVideo,
  random,
  useCurrentFrame,
} from "remotion";
import { BUILT_IN_CLIPS } from "@vd/core";
import { mediaUrl } from "./media";
import { FPS, HEIGHT, WIDTH } from "./types";

type Look = { speed: number; streak: number; glow: [string, string] };
export const ANIMATED: Record<string, Look> = {
  starfield: { speed: 0.05, streak: 0, glow: ["#1b2a6b", "#3a1457"] },
  ice: { speed: 0.03, streak: 0, glow: ["#0d5c75", "#123a7a"] },
  signal: { speed: 0.08, streak: 0.01, glow: ["#7a1230", "#3a1457"] },
  warp: { speed: 0.7, streak: 0.06, glow: ["#2440a8", "#5a1f8a"] },
};

const STARS = Array.from({ length: 420 }, (_, i) => ({
  x: random(`x${i}`) * 2 - 1,
  y: random(`y${i}`) * 2 - 1,
  z: random(`z${i}`),
  size: 1 + random(`s${i}`) * 2.2,
}));

const Stars = ({ look }: { look: Look }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const t = useCurrentFrame() / FPS;
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext("2d")!;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.lineCap = "round";
    ctx.strokeStyle = "#dfe8ff";
    for (const s of STARS) {
      const z = 1 - ((s.z + t * look.speed) % 1);
      const point = (depth: number) => {
        const k = 0.35 / Math.max(depth, 0.02);
        return [WIDTH / 2 + s.x * k * WIDTH, HEIGHT / 2 + s.y * k * HEIGHT] as const;
      };
      const [x, y] = point(z);
      const [px, py] = point(z + look.streak);
      ctx.globalAlpha = Math.min(1, (1 - z) * 1.6);
      ctx.lineWidth = s.size * (0.6 + (1 - z) * 2);
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x + 0.01, y);
      ctx.stroke();
    }
  });
  const drift = Math.sin(t / 7) * 8;
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse at ${30 + drift}% 25%, ${look.glow[0]}, transparent 60%),
          radial-gradient(ellipse at ${72 - drift}% 78%, ${look.glow[1]}, transparent 60%), #04050d`,
      }}
    >
      <canvas ref={ref} width={WIDTH} height={HEIGHT} />
    </AbsoluteFill>
  );
};

/** `name` is an animated look, or "file.mp4#seconds" for a clip that loops. */
export const Background = ({ name }: { name: string }) => {
  const look = ANIMATED[name];
  if (look) return <Stars look={look} />;
  const [file, seconds] = name.split("#") as [string, string];
  return (
    <AbsoluteFill style={{ backgroundColor: "black" }}>
      <Loop durationInFrames={Math.max(1, Math.floor(Number(seconds) * FPS))}>
        <OffthreadVideo muted src={mediaUrl(file)} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      </Loop>
      {/* Keeps captions readable over any footage. The studio's own clips were drawn for this, so they need less. */}
      <AbsoluteFill
        style={{
          backgroundColor: `rgba(0,0,0,${Object.keys(BUILT_IN_CLIPS).some((n) => file.endsWith(`/${n}`) || file === n) ? 0.12 : 0.4})`,
        }}
      />
    </AbsoluteFill>
  );
};

/** Seconds that one picture takes to fade into the next. */
export const PICTURE_FADE = 0.35;
type PictureProps = { src: string; move: number; seconds: number; fade: boolean };
/** A still picture with a slow camera: in, then out, drifting a different way each time. */
export const Picture = ({ src, move, seconds, fade }: PictureProps) => {
  const frame = useCurrentFrame();
  const done = Math.min(1, frame / (seconds * FPS));
  const scale = move % 2 ? 1.14 - 0.1 * done : 1.04 + 0.1 * done;
  // The smallest scale leaves 2% to spare on each side.
  const drift = [0, 3, -3][move % 3]! * (done - 0.5);
  const opacity = fade ? interpolate(frame, [0, PICTURE_FADE * FPS], [0, 1], { extrapolateRight: "clamp" }) : 1;
  return (
    <AbsoluteFill style={{ backgroundColor: "black", opacity }}>
      <Img
        src={mediaUrl(src)}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: `scale(${scale}) translateX(${drift}%)`,
          // Lets the browser move it without painting it again. A finished video has all the time it needs.
          willChange: getRemotionEnvironment().isPlayer ? "transform" : undefined,
        }}
      />
      <AbsoluteFill style={{ backgroundColor: "rgba(0,0,0,.14)" }} />
    </AbsoluteFill>
  );
};
