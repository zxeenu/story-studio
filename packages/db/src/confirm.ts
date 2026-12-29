import { createInterface } from "node:readline/promises";

// npm keeps "--yes" for itself when the "--" is left out, but passes it on this way.
const yes = process.argv.includes("--yes") || process.env.npm_config_yes === "true";

/** Ask before something that can't be undone. Without a terminal to ask in, --yes is needed. */
export async function confirmed(question: string, command: string) {
  if (yes) return true;
  if (!process.stdin.isTTY) {
    console.log(`\nAdd --yes to go ahead without being asked: ${command} --yes`);
    process.exitCode = 1;
    return false;
  }
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await prompt.question(`\n${question} (y/N) `);
  prompt.close();
  if (/^y(es)?$/i.test(answer.trim())) return true;
  console.log("Nothing was changed.");
  return false;
}
