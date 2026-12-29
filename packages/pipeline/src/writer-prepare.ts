import "@vd/core/env";
import { prepareWriter } from "./writer-install";

try {
  console.log(`  ok  Story writer: ${await prepareWriter()}`);
} catch (e) {
  console.error((e as Error).message);
  process.exit(1);
}
