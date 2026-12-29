# Story studio

Write short stories, and get narrated, captioned TikTok videos split into numbered parts.

```
nvm install     # switch to the Node version in .nvmrc
npm run setup   # install everything; safe to run again at any time
npm run dev     # start everything, then open http://localhost:4400
```

You need Node 22.12+ (`.nvmrc` picks 26), ffmpeg, and Docker. Setup checks for them and handles the rest.
For ElevenLabs voices, add your key to `.env` and restart. Kokoro voices work without one.

| Command | What it does |
|---|---|
| `npm run dev` | Everything, with code changes showing up as you save |
| `npm run setup -- --force` | Reinstalls from scratch and empties the job queue, after asking. Keeps `.env`, the database, media, videos and saved speech |
| `npm start` | Everything, from a finished build |
| `npm test`, `npm run typecheck` | Checks |

## Where things live

- `data/studio.sqlite`: stories, the history of your videos, and media credits (SQLite, through Drizzle). It isn't in git, so back it up.
- `assets/`: your clips and music. `out/ready/`: finished videos.
- Redis: only the jobs in progress. Each video is a chain of separate BullMQ jobs: voice, timing, one render per part, then saving.
- `stories/*.json`: sample stories, added once to a new database.

To use a hosted Turso database instead of the file, set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env`.
Clips and videos stay on the computer running the studio.

## Changing the database

Edit `packages/db/src/schema.ts`, then run `npm run db:generate -- --name what-changed`.
`npm run setup`, `npm run dev` and `npm start` apply new migrations. `npm run db:studio` lets you browse the data.
All queries live in `packages/db/src/index.ts`.
