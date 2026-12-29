/**
 *   npm run db:restore                  lists the backups
 *   npm run db:restore -- <name>        puts one back, after asking
 */
import { backupFolder, listBackups, restore } from "./backups";
import { client } from "./client";
import { confirmed } from "./confirm";
import { prepareDatabase } from "./migrate";

const name = process.argv.slice(2).find((a) => !a.startsWith("--"));
const backups = await listBackups();
if (!name) {
  console.log(backups.length ? `Backups in ${backupFolder}, newest first:` : "There are no backups yet.");
  for (const b of backups) console.log(`  ${b.name}  ${new Date(b.at).toLocaleString()}  ${Math.ceil(b.size / 1024)} KB`);
  if (backups.length) console.log("\nTo put one back: npm run db:restore -- <name>");
} else if (!backups.some((b) => b.name === name)) {
  console.log("There is no backup with that name. To list them: npm run db:restore");
  process.exitCode = 1;
} else {
  console.log(`This replaces everything in the database with ${name}. What's there now is backed up first.`);
  if (await confirmed("Restore it?", `npm run db:restore -- ${name}`)) {
    await restore(name);
    await prepareDatabase();
    console.log("\nRestored.");
  }
}
client.close();
