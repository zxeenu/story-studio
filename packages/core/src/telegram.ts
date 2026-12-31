/** What a request from a Telegram chat turns into, going by the settings. */

/** Sprentor knows the studio's messages by this, so it can't be left out. */
export const BOT_MARK = "🤖";
/** The most that Telegram allows under a video. */
const CAPTION_LETTERS = 1024;
const HOUR = 3_600_000;

/** Fills in {name} and {title}, each in one go, so a title with braces in it is left alone. */
export const botText = (template: string, values: { name: string; title?: string }, after = "") => {
  const text = template.replace(/\{(name|title)\}/g, (_, key: "name" | "title") => values[key] ?? "").trim();
  return `${BOT_MARK} ${text}`.slice(0, CAPTION_LETTERS - after.length).trimEnd() + after;
};

/** The start of a long request, up to a whole word. Null keeps all of it. */
export function shortened(text: string, letters: number | null) {
  if (letters === null || text.length <= letters) return text;
  const cut = text.slice(0, letters);
  // A single endless word is cut wherever it has to be.
  return (/\s/.test(text[letters]!) ? cut : cut.replace(/\s+\S*$/, "")).trimEnd();
}

/** When a request is too old to start on or to post. Never later than Sprentor said. */
export const tooOldAt = (at: Date, staleAt: Date, hours: number) =>
  new Date(Math.min(staleAt.getTime(), at.getTime() + hours * HOUR));
