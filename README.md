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
| `npm run setup -- --force` | Reinstalls from scratch and empties the job queue, after asking. Keeps `.env`, stories, media, videos and saved speech |
| `npm start` | Everything, from a finished build |
| `npm test`, `npm run typecheck` | Checks |

Stories are saved in `stories/`, clips and music in `assets/`, and finished videos in `out/ready/`.
Each video is a chain of separate BullMQ jobs: voice, timing, one render per part, then saving.
