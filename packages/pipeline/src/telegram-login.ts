/**
 *   npm run telegram:login            logs the studio in to your Telegram account
 *   npm run telegram:login -- --out   logs it out again
 */
import "@vd/core/env";
import { Writable } from "node:stream";
import { createInterface } from "node:readline/promises";
import { forgetLogin, saveLogin, telegramAccount, telegramClient, withLogin } from "./telegram";

let hidden = false;
const output = new Writable({
  write(chunk, _, next) {
    if (!hidden) process.stdout.write(chunk);
    next();
  },
});
const prompt = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const ask = async (question: string, secret = false) => {
  // The question has to go through the prompt, which clears the line before it waits for an answer.
  const typed = prompt.question(question);
  hidden = secret;
  const answer = (await typed).trim();
  if (secret) process.stdout.write("\n");
  hidden = false;
  return answer;
};

async function run() {
  const { account } = await telegramAccount();
  if (process.argv.includes("--out")) {
    if (!account) return console.log("The studio isn't logged in to Telegram.");
    await withLogin((tg) => tg.logOut()).catch((e: Error) =>
      console.log(
        `Telegram couldn't be told (${e.message}). To be sure, end the session on your phone, under Settings > Devices.`,
      ),
    );
    await forgetLogin();
    return console.log("Logged out.");
  }
  if (!process.stdin.isTTY)
    throw new Error("Run this in a terminal, because it asks for the code that Telegram sends you.");
  if (account) return console.log(`Already logged in as ${account.name}. To log out: npm run telegram:login -- --out`);
  const tg = telegramClient();
  try {
    const me = await tg.start({
      phone: () => ask("Phone number, with the country code: "),
      code: () => ask("Code from Telegram: "),
      password: () => ask("Two-step verification password: ", true),
      codeSentCallback: () => console.log("Telegram sent you a code, most likely in the Telegram app."),
      invalidCodeCallback: (type) =>
        console.log(type === "code" ? "That code isn't right. Try again." : "That password isn't right. Try again."),
    });
    await saveLogin({ id: me.id, name: me.displayName, session: await tg.exportSession() });
    console.log(`Logged in as ${me.displayName}. Restart the studio if it's running.`);
  } finally {
    await tg.destroy().catch(() => {});
  }
}
await run().catch((e: Error) => {
  console.error(e.message);
  process.exitCode = 1;
});
prompt.close();
