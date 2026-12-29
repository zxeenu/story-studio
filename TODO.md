# To do

## Use it remotely

**The studio has no login. Don't put it on the internet until "Real hosting" is done.**
Today it only accepts connections from its own computer (see the checks at the top of `apps/studio/src/server.ts`).

Decide first:

- [ ] Private access, real hosting, or private access now and hosting later (suggested)
- [ ] Will anyone else use it? If so, does each person need their own stories?

### Private access (Tailscale)

The studio stays on this computer, which has to be on.

- [ ] Install Tailscale on this computer and the devices that will use it
- [ ] Add a setting for extra allowed addresses, and allow the Tailscale one
- [ ] Test editing, previews and downloads from a phone

### Real hosting

- [ ] Login, required for every page, API request and media file
- [ ] HTTPS
- [ ] Limit login attempts, and cap ElevenLabs use
- [ ] Limit upload size and total storage
- [ ] Docker setup for the studio, worker, speech service and Redis
- [ ] Pick a server: at least 4 cores and 8 GB of memory, as rendering is CPU-heavy
- [ ] Backups for the database, clips, music and finished videos
- [ ] Check whether Remotion needs a paid license for this use

### Only if the web page and rendering run on different machines

One machine can keep using the local database file.

- [ ] Create a Turso database, and set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env`
- [ ] Copy the existing data over (a new database starts with only the sample story)
- [ ] Test against Turso itself; so far only a local libSQL server has been tested
- [ ] Shared storage for clips, music, speech and videos, such as Cloudflare R2

## Look after the data

- [ ] Daily backup of `data/studio.sqlite`, keeping the last 7 days
- [ ] Export stories from the studio to JSON files in `stories/`, so `npm run db:fresh` can't lose them
- [ ] Delete `data/studio.db`, the old Prisma database, once the new one has proved itself

## Voices

- [ ] Add the ElevenLabs key to `.env` and restart
- [ ] Test ElevenLabs for real: listing voices, word timings with `eleven_v4`, and caption sync
- [ ] Check that the ElevenLabs plan allows commercial use
- [ ] Pick a narrator

## Videos

- [ ] Replace the placeholder music with real tracks, and keep proof of each license
- [ ] Add real background footage (NASA, Pexels, Pixabay); vertical clips work best
- [ ] Make stories long enough for each part to pass a minute

## Features

Suggested order: export and backups (above), then these.

### First

- [ ] Generate stories in the app: type an idea, get a few drafts, keep one. Needs an AI API key
- [ ] Hook tester: several opening lines for a story, with a version of the video for each
- [ ] Sound effects on scenes, from `assets/sfx`
- [ ] Post kit for each finished video: caption, hashtags, credits, cover image, and a "posted" checkbox with the link

### Better videos

- [ ] Caption styles to choose from
- [ ] Music that gets quieter under speech and builds towards the twist
- [ ] Search Pexels and NASA clips in the app, saving their credits
- [ ] Two voices: a narrator and a character
- [ ] More animated backgrounds: black hole, planet flyby, drifting astronaut
- [ ] Other shapes: 1:1 and 16:9

### Making more of them

- [ ] Batch rendering: queue many stories at once
- [ ] Series: recurring characters, a shared look and episode numbers
- [ ] Content calendar
- [ ] Results tracking: compare views and watch time by hook, voice and length
- [ ] Other languages: translate a story and narrate it again
- [ ] Add many stories at once from a CSV
- [ ] Posting to TikTok (their API needs app approval)
