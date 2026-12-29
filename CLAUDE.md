# Rules

- **`.env` is off limits.** Never read, search, print, copy, edit, overwrite or delete it, by any tool, command or script, and never print the values it holds. The user manages it by hand.
  - To add or document a setting, change `.env.example` and tell the user what to put in `.env`.
  - Project commands such as `npm run vd` may load `.env` themselves when they run.
  - `npm run setup` may create `.env` from `.env.example` when there is none. It must never read or change an existing one.
