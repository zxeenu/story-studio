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
| `npm run db:fresh` | Empties the database and adds the files in `stories/` again, after a backup and asking. Stories without a file are not added back |
| `npm test`, `npm run typecheck` | Checks |

## Where things live

- `data/studio.sqlite`: stories, the history of your videos, and media credits (SQLite, through Drizzle). It isn't in git; see Backups.
- `assets/`: your clips and music. `out/ready/`: finished videos.
- Redis: only the jobs in progress. Each video is a chain of separate BullMQ jobs: voice, timing, one render per part, then saving.
- `stories/*.json`: stories to ingest. `npm run setup` does it too.

To use a hosted Turso database instead of the file, set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env`.
Clips and videos stay on the computer running the studio.

## Writing stories with an AI

The **Prompt** page in the studio has a prompt to copy into any AI chat, and a box to paste the answer into.
Its text is `prompts/story.md`; the `{{...}}` parts are filled in with your idea, voice, backgrounds and music.

## Backups

While the studio runs, it backs up the database once a day to `data/backups` and keeps the last 7. `npm run db:fresh` and restoring also save a backup first.
Make one, or put one back, on the **Settings** page, or with `npm run db:backup` and `npm run db:restore`.

- Set `BACKUP_DIR` in `.env` to another drive or a synced folder. Otherwise a broken disk takes the backups too.
- Clips, music and finished videos are not included.
- A Turso database isn't backed up here, because Turso keeps its own backups.

**Export** on the Stories page, or `npm run export`, writes every story to `stories/`, to keep in git.
A file with changes that were never ingested is skipped, not overwritten.

## Adding stories from files

In the studio, **Import JSON** on the Stories page takes files or pasted text and puts them straight into the database.
To keep stories as files in the project instead:

Put stories in `stories/`, one per file. Each needs a `slug`: its permanent name, unlike any other story's. `stories/europa.json` is an example.

```
npm run ingest                            # everything in stories/
npm run ingest -- path/to/story.json      # only these files
```

`npm run setup` also ingests everything in `stories/`, so a story you deleted in the studio comes back if its file is still there.

If a story is already in the database but the file says something new, the file becomes the story's next version.
A file that matches any earlier version changes nothing. If any file has a mistake, nothing is written.

## Story versions

Edits in the studio go into the current version. Versions that came from a file, or that a video was made from, never change: editing one starts the next. The **Version** button in the editor switches between them, and **Import a new version** there adds JSON as the next version, whatever slug it has.
**Edit as JSON**, in the story's "…" menu, saves every change as a new version.

## Making videos

A story version gets one quick draft and one full video. **Make video** won't make another unless you tick **Make another one anyway** (`npm run vd -- add <story> --again` on the command line). Changing a video's background always makes a new one.

## Approving and posting

A finished video needs your approval on the **Videos** page before its post kit opens. The kit has the caption, the cover image, downloads, and a place to record where each part is posted.
The **Settings** page turns posting channels on and off (TikTok, YouTube Shorts, Instagram Reels, Facebook Reels) and sets hashtags to add on each. Nothing is sent by itself yet. To add a channel, edit `packages/core/src/channels.ts`.
To skip that step, turn on **Approve new videos automatically** on the **Settings** page. Quick drafts are never approved.

## Changing the database

Edit `packages/db/src/schema.ts`, then run `npm run db:generate -- --name what-changed`.
`npm run setup`, `npm run dev` and `npm start` apply new migrations. `npm run db:studio` lets you browse the data.
All queries live in `packages/db/src/index.ts`.
