/** Stories told with a drawn picture for every moment. */
import type { Story } from "./story";
import { countWords } from "./words";

/** The background that shows a scene's own picture. */
export const ILLUSTRATED = "illustrated";
/** How every picture looks. Image models draw paper borders and gibberish lettering unless told not to. */
const PICTURE_STYLE =
  "Moody graphic novel illustration, bold ink outlines, rough gouache texture, limited palette of deep teal shadows and warm amber light, dramatic low-key lighting, cinematic vertical composition. Full-bleed artwork that fills the whole frame to every edge, no border, no margin. No text, no lettering. A picture without words.";

export const isIllustrated = (story: Story, scene: number) =>
  (story.scenes[scene]?.background ?? story.background) === ILLUSTRATED;
export const usesPictures = (story: Story) => story.scenes.some((_, i) => isIllustrated(story, i));

/** The scene whose picture is on screen during this one: its own, or else the last one before it. */
export function pictureScene(story: Story, scene: number): number | null {
  const own = story.scenes.findLastIndex((s, i) => i <= scene && s.picture);
  const found = own >= 0 ? own : story.scenes.findIndex((s) => s.picture);
  return found >= 0 ? found : null;
}

export const mentions = (text: string, name: string) => {
  const plain = name.replace(/^the\s+/i, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\p{L}\\p{N}])${plain}(?![\\p{L}\\p{N}])`, "iu").test(text);
};

/** What the image model is told. It never saw the story, so everyone named is described again. */
export function picturePrompt(story: Story, scene: number): string {
  const shows = story.scenes[scene]?.picture?.shows ?? "";
  const looks = (story.cast ?? []).filter((c) => mentions(shows, c.name)).map((c) => `${c.name}: ${c.look}.`);
  return [shows, ...looks, PICTURE_STYLE].join(" ").replace(/\.\./g, ".");
}

/** Short scenes share a picture, so each one stays up for about 6 seconds. Lists the scenes of every moment. */
export function pictureMoments(story: Story): number[][] {
  const moments: number[][] = [];
  let words = Infinity;
  story.scenes.forEach((s, i) => {
    if (words >= 14 || story.scenes[i - 1]?.breakAfter) {
      moments.push([]);
      words = 0;
    }
    moments.at(-1)!.push(i);
    words += countWords(s.text);
  });
  return moments;
}
