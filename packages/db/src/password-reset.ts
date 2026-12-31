/** npm run password:reset: forgets the studio's password, for when nobody knows it any more. */
import { confirmed } from "./confirm";
import { closeDatabase, forgetLogin, readLogin } from "./index";

if (!(await readLogin())) console.log("The studio has no password. The next visitor chooses one.");
else {
  console.log("This forgets the password and ends every login. Stories, videos and settings stay.");
  console.log("Whoever opens the studio next chooses the new one, so do that right away.");
  if (await confirmed("Forget it?", "npm run password:reset --")) {
    await forgetLogin();
    console.log("\nForgotten. Open the studio and choose a new one.");
  }
}
closeDatabase();
