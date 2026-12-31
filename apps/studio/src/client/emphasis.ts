/** Red words, typed between asterisks: "She said *never*." */
import { plainWord } from "@vd/video";

type Marked = { text: string; emphasis: string[] };

/** What to edit: the text with its red words marked. Punctuation stays outside. */
export function withMarks({ text, emphasis }: Marked): string {
  const strong = new Set(emphasis.map(plainWord));
  return text.replace(/\S+/g, (word) => {
    if (!strong.has(plainWord(word)) || !plainWord(word)) return word;
    const [, before, inside, after] = /^([^\p{L}\p{N}]*)(.*[\p{L}\p{N}])([^\p{L}\p{N}]*)$/u.exec(word)!;
    return `${before}*${inside}*${after}`;
  });
}

/** What was meant. An asterisk is never spoken, so one without a partner is left out too. */
export function readMarks(typed: string): Marked {
  const emphasis = new Set<string>();
  const text = typed
    .replace(/\*([^*\n]+)\*/g, (_, inside: string) => {
      // The whole word turns red, also when only a piece of it is marked.
      return inside.replace(/\S+/g, (w) => `\u0001${w}`);
    })
    .replace(/\*/g, "");
  for (const word of text.split(/\s+/)) if (word.includes("\u0001") && plainWord(word)) emphasis.add(plainWord(word));
  return { text: text.replaceAll("\u0001", ""), emphasis: [...emphasis] };
}

export const sameMarks = (a: Marked, b: Marked) => {
  const red = ({ text, emphasis }: Marked) => {
    const said = new Set(text.split(/\s+/).map(plainWord));
    return [...new Set(emphasis.map(plainWord))]
      .filter((w) => said.has(w))
      .sort()
      .join(" ");
  };
  return a.text === b.text && red(a) === red(b);
};
