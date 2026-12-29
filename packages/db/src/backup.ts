/** npm run db:backup */
import { backUp, backupFolder } from "./backups";
import { client } from "./client";

const name = await backUp("manual");
console.log(name ? `Saved ${backupFolder}/${name}` : "This database is on Turso, which keeps its own backups.");
client.close();
