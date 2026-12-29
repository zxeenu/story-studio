import { staticFile } from "remotion";

/** The renderer passes bare file names; the browser preview passes full paths. */
export const mediaUrl = (src: string) => (src.startsWith("/") ? src : staticFile(src));
