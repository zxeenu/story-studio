import { Composition } from "remotion";
import { StoryPart } from "./StoryPart";
import { FPS, HEIGHT, WIDTH, type PartProps } from "./types";

const sample: PartProps = {
  title: "The Last Lighthouse on Europa",
  part: 1,
  total: 2,
  duration: 4,
  speech: [],
  words: [
    { text: "Something", start: 0.2, end: 0.8, emphasis: false },
    { text: "blinked", start: 0.8, end: 1.3, emphasis: true },
    { text: "back.", start: 1.3, end: 1.9, emphasis: false },
  ],
  scenes: [{ start: 0, end: 4, background: "starfield" }],
  cardAt: 2.5,
  music: null,
  showSafeZones: true,
};

export const Root = () => (
  <Composition
    id="StoryPart"
    component={StoryPart}
    width={WIDTH}
    height={HEIGHT}
    fps={FPS}
    durationInFrames={120}
    defaultProps={sample}
    calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil(props.duration * FPS) })}
  />
);
