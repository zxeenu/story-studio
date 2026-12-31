# To do

## Use it remotely

**The studio has a password now, but don't put it on the internet until "Real hosting" is done.**
It still only accepts connections from its own computer (see the checks at the top of `apps/studio/src/server.ts`).

Decide first:

- [ ] Private access, real hosting, or private access now and hosting later (suggested)
- [ ] Will anyone else use it? If so, does each person need their own stories?

### Private access (Tailscale)

The studio stays on this computer, which has to be on.

- [ ] Install Tailscale on this computer and the devices that will use it
- [ ] Add a setting for extra allowed addresses, and allow the Tailscale one
- [ ] Test editing, previews and downloads from a phone

### Real hosting

- [x] Login, required for every API request and media file. One password for everyone, and a public page in front
- [ ] Let only the owner choose the first password: online, whoever opens the studio first could
- [ ] HTTPS
- [x] Limit login attempts
- [ ] Cap ElevenLabs use
- [ ] Limit upload size and total storage
- [ ] Docker setup for the studio, worker, speech service and Redis
- [ ] Pick a server: at least 4 cores and 8 GB of memory, as rendering is CPU-heavy
- [ ] Backups for the database, clips, music and finished videos
- [ ] Check whether Remotion needs a paid license for this use

### Only if the web page and rendering run on different machines

One machine can keep using the local database file.

- [x] Create a Turso database, and set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in `.env`
- [x] Copy the existing data over, with `npm run db:to-turso`
- [ ] Test against Turso itself; so far only a local libSQL server has been tested
- [ ] Shared storage for clips, music, speech and videos, such as Cloudflare R2

## Look after the data

- [ ] Set `BACKUP_DIR` in `.env` to another drive or a synced folder
- [ ] Back up clips, music, pictures and finished videos; only the database is covered
- [ ] A way to delete pictures that no story uses any more; `data/pictures` only grows
- [x] Delete `data/studio.db`, the old Prisma database, once the new one has proved itself

## Voices

- [x] Add the ElevenLabs key to `.env` and restart
- [x] Test ElevenLabs for real: listing voices and word timings with `eleven_v4`
- [ ] Check that the ElevenLabs plan allows commercial use
- [x] Pick a narrator: ElevenLabs' Adam, or Kokoro's Heart and Daniel

## Videos

- [x] Replace the placeholder music with real tracks, and keep proof of each license
- [ ] Add real background footage (NASA, Pexels, Pixabay); vertical clips work best
- [ ] Replace the Minecraft test clip with one that has a license, before posting or earning anything with it
- [x] Make stories long enough for each part to pass a minute

## Channels

TikTok can receive approved videos as drafts. The other channels are posted to by hand from the post kit. Channels are listed in `packages/core/src/channels.ts`
and switched on in Settings. Sending automatically has to go through `approvedPart` in `packages/db/src/index.ts`, so
nothing unapproved is sent, and only to channels that are on.

- [ ] Accounts: connect each channel, keeping its keys out of the database and git
- [ ] A setting per channel: post by hand, or send approved videos by itself
- [ ] Check the Instagram and Facebook limits against Meta's own docs; the current ones come from other sites
- [ ] Look into the posting APIs of YouTube, Instagram and Facebook, starting with their review rules

### TikTok

TikTok's API won't suit automatic public posting: it needs an audit, and
their guidelines turn down apps that only post to your own accounts. Sending drafts is the realistic option.

- [x] Send approved videos to TikTok as drafts, to finish and post on the phone
  - Auto-approve on the Settings page then means videos go to drafts without asking
  - Drafts carry only the video, so the caption still has to be copied
  - TikTok allows 5 unposted uploads in 24 hours
- [ ] Register a TikTok developer app, and connect it in Settings (steps in `README.md`)
- [ ] Test sending for real. TikTok's docs don't say whether a sandbox, or an app that hasn't been reviewed, may send drafts
- [ ] Read views, likes, comments and shares of public posts (`video.list`). It has no watch time

## Features

### First

- [x] Generate stories in the app: type an idea, get a few drafts, keep one. Runs on this computer, see "Story writer" in README.md
- [x] Try the story writer with the real model. `gemma4:12b` is fast and good enough for the Telegram chat
- [x] Claude and Gemini as writers, with the model on this computer as a stand-in
- [ ] Compare a story by Claude with one by the model on this computer, once the Anthropic account has credits
- [ ] Hook tester: several opening lines for a story, with a version of the video for each
- [x] Sound effects on scenes, from `assets/sfx`

### Better videos

- [x] Caption styles to choose from
- [ ] Music that gets quieter under speech and builds towards the twist
- [ ] Search Pexels and NASA clips in the app, saving their credits
- [x] Characters with voices of their own
- [x] Voice presets that change in every story at once
- [x] Illustrated stories: a drawn picture for every moment
- [ ] An art style of our own: train a LoRA on 20 to 40 images we have the rights to, on the `image-style` branch
- [ ] Livelier pictures: people still stand and watch too often
- [ ] More animated backgrounds: black hole, planet flyby, drifting astronaut
- [ ] Other shapes: 1:1 and 16:9

### Making more of them

- [x] Take story requests from a Telegram chat, through Sprentor, and post the videos back
- [x] Talk back to Sprentor: 👍 when a video is posted, and settings from the chat with `.story-set`
- [x] Sagas: a chat tells one long story together, and can remix it
- [x] `.story` without an idea: a random kind, and an idea to start from
- [x] Kinds of story made up from a chat, and a chaos setting
- [x] Remix a single story into another kind, as its next version
- [ ] Try sagas and remixes in a real chat, from `.story` to the posted video
- [ ] Stop the writer from ending a line on "The Toaster says", with what was said missing or in the wrong voice
- [x] Batch rendering: queue many stories at once
- [x] Series: recurring characters, a shared look and episode numbers
- [ ] Content calendar
- [ ] Results tracking: compare views and watch time by hook, voice and length
- [ ] Other languages: translate a story and narrate it again
- [ ] Add many stories at once from a CSV
