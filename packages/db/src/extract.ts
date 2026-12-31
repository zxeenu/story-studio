/** Where the JSON that opens at `start` closes, or -1 if it never does. */
function closing(text: string, start: number) {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i;
  }
  return -1;
}

const looksLikeStory = (json: unknown): boolean =>
  Array.isArray(json)
    ? json.some(looksLikeStory)
    : typeof json === "object" && json !== null && ("scenes" in json || "slug" in json);

/**
 * Every story in some text, as JSON text. The text can be plain JSON, or an AI answer or whole
 * chat with other words around the stories. Broken stories are included, so they get reported.
 */
export function storiesIn(text: string): string[] {
  const whole = text.replace(/^\uFEFF/, "").trim();
  try {
    if (typeof JSON.parse(whole) === "object") return [whole];
  } catch {}
  const found: string[] = [];
  const opening = /\{\s*"|\[\s*\{/g;
  for (let m = opening.exec(whole); m; m = opening.exec(whole)) {
    const end = closing(whole, m.index);
    const part = whole.slice(m.index, end < 0 ? undefined : end + 1);
    let isStory: boolean;
    try {
      isStory = looksLikeStory(JSON.parse(part));
    } catch {
      isStory = /"(scenes|slug)"/.test(part);
    }
    if (isStory) found.push(part);
    if (end < 0 && isStory) break;
    if (end >= 0) opening.lastIndex = end + 1;
  }
  return found;
}
