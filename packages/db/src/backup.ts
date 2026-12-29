/** npm run db:backup */
import { backUp, backupFolder } from "./backups";
import { client } from "./client";

console.log(`Saved ${backupFolder}/${await backUp("manual")}`);
client.close();
