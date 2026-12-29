import { client } from "./client";
import { prepareDatabase } from "./migrate";

await prepareDatabase();
client.close();
