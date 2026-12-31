import { expect, test } from "vitest";
import { channelCaption, channelWarnings } from "./channels";

test("channel hashtags join the caption's own, without repeats", () => {
  expect(channelCaption("Title\n\n#scifi #space\n\nMusic by A", ["Space", "shorts"])).toBe(
    "Title\n\n#scifi #space #shorts\n\nMusic by A",
  );
  expect(channelCaption("Title", ["shorts"])).toBe("Title\n\n#shorts");
  expect(channelCaption("Title\n\n#scifi", [])).toBe("Title\n\n#scifi");
});

test("warns about each platform's own limits", () => {
  const post = { title: "x".repeat(101), caption: "#a #b #c #d #e #f", duration: 200 };
  expect(channelWarnings("tiktok", post)).toEqual([]);
  expect(channelWarnings("youtube", post)).toHaveLength(2);
  expect(channelWarnings("instagram", post)).toHaveLength(1);
});
