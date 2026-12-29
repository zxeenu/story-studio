# Rules

- **`.env` is off limits.** Never read, search, print, copy, edit, overwrite or delete it, by any tool, command or script, and never print the values it holds. The user manages it by hand.
  - To add or document a setting, change `.env.example` and tell the user what to put in `.env`.
  - Project commands such as `npm run vd` may load `.env` themselves when they run.
  - `npm run setup` may create `.env` from `.env.example` when there is none. It must never read or change an existing one.
- **`data/accounts/` is off limits.** It holds the logins for Telegram and TikTok, and anyone with those files can use the accounts. Never read, search, print, copy, edit, overwrite or delete anything in it, by any tool, command or script, and never print what the files hold.
  - Checking that a file exists, who can read it, or that git ignores it is fine.
  - The studio, `npm run telegram:login` and the Connect and Disconnect buttons use these files themselves. Only the user logs in or out.
  - Tests use stand-ins and a data folder of their own, never the real logins.
