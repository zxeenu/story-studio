# Story studio

Write a short story, and get narrated, captioned vertical videos for TikTok, split into numbered parts.

![Four frames from a video: captions with one word in red, the title and part at the top, and a card announcing part 2](docs/frames.png)

- **Captions in time with the voice**, word by word, with the words you pick in red.
- **Parts made for you.** Long stories are split, with a "Part 2 →" card at the end of one and a recap at the start of the next.
- **Free or paid voices.** Kokoro runs on your computer. ElevenLabs works with your own key.
- **Backgrounds you can swap**, for a whole story or a single scene: built-in animations, your own clips, or a drawn picture for every moment.
- **A clear narrator.** New stories start with a steady voice, no music and a flight through a nebula, or a background you choose in Settings. Set the speaking speed for each story.
- **Characters with voices of their own.** Set up a story's characters once, choose who says each scene, and the studio evens out the loudness and joins the lines.
- **Listen before you make anything.** Play any scene on its own, in the voice of whoever says it.
- **Sound effects** on any scene, from a starter set or your own files.
- **Four caption styles:** classic yellow, a moving box, one big word, or clean white.
- **Voice presets.** Give a voice a name, such as "Bean", and change it in every story at once.
- **Remix any story** into another kind, such as a quiet horror into an absurd comedy, as its next version.
- **Series.** Each new episode keeps the cast, voices and look of the last one.
- **Music that makes room.** It drops under the voice and rises in the pauses.
- **Stories written for you**, by a free AI model on your computer, Claude or Gemini, in nine kinds from quiet horror to unhinged drama.
- **Requests from a Telegram chat.** Friends ask with `.story`, with or without an idea, and the video is posted back. You change the settings there too.
- **Sagas.** A chat can tell one long story together, one request at a time, and then remix it into nonsense.
- **Nothing gets lost.** Stories have versions, the database is backed up daily, and failed steps are tried again.
- **Behind a password.** Without it, there's only a public page that shows what the studio does.

![The story editor, with scenes in the middle and a phone preview on the right](docs/studio.png)

## Get started

Install these first. Setup checks for them, and tells you what's missing:

| Needed | How to get it |
|---|---|
| [Node](https://nodejs.org) 22.12 or newer | `nvm install` in this folder, or the Node website |
| [ffmpeg](https://ffmpeg.org/download.html), which includes ffprobe | Ubuntu or Debian: `sudo apt install ffmpeg`. Mac: `brew install ffmpeg` |
| [Docker](https://docs.docker.com/get-docker/) with Compose | The Docker website. It has to be running |

Then, in this folder:

```sh
npm run setup   # installs everything; the first time downloads about 1 GB
npm run dev     # starts everything
```

Open **http://localhost:4400** and [choose a password](#password). There's a sample story to try, and Ctrl+C stops everything. No settings are needed: the [optional extras](#settings-in-env) are off until you add them to `.env`.

### Password

The first time you open the studio, you choose its password. Without it, only the public page can be seen: no stories, videos or files.

![The public page, with an example video playing on a phone and the button into the studio](docs/landing.png)

- **A login lasts 30 days.** Change the password or log out on the **Settings** page. A new password ends all other logins.
- **After 5 wrong tries,** the studio takes a break of half a minute, and a longer one after each wrong try from then on.
- **Forgot it?** Run `npm run password:reset`, then open the studio and choose a new one.
- **To do without,** put `GUEST_MODE=on` in `.env` and restart the studio. Then whoever can open the address can use everything.

Only a scrypt hash of the password is saved, in the database and so in its backups. The studio still only answers this computer: see [`TODO.md`](TODO.md) for what's needed before it can go online.

### ElevenLabs voices (optional)

The Kokoro voices are free and need no key. To use ElevenLabs as well:

1. On the [ElevenLabs website](https://elevenlabs.io/app), open **Developers**, then **API Keys**, and create a key.
2. Keep **Restrict Key** on, and allow only these:

   | Permission | Access | What the studio does with it |
   | --- | --- | --- |
   | Text to Speech (`text_to_speech`) | On | Makes the voiceovers. Required |
   | Voices (`voices_read`) | Read | Lists the voices to choose from. Required |
   | User (`user_read`) | Read | Shows the credits you have left. Recommended |

3. If you like, give the key a credit limit, so it can never use more than that.
4. Put the key in `.env` as `ELEVENLABS_API_KEY`, then restart the studio.

You can change a key's permissions later without making a new one. If a required one is missing, the studio's error names it. Without `user_read`, the studio only learns that credits are low when ElevenLabs refuses a request.

The AI prompt follows your credits too: ElevenLabs' Adam narrates when there are enough for a whole story, only plays a character when there are fewer, and is left out when they run out.

When credits run low, the ElevenLabs voices are switched off and new stories start with a free voice. If a story needs more credits than you have, **Use free voices** under the preview swaps its voices for free ones.

## From story to post

1. **Write.** Start a new story, have an AI [write one for you](#story-writer-optional), or copy the prompt on the **Prompt** page into any AI chat and paste its answer back.
2. **Preview.** Pick a voice, background and music, and watch it on the phone beside the editor. Free voices are made as you write. Paid ones wait for you to press the button.
3. **Make the video.** Try a **Quick draft** first: it's half size, with the areas TikTok covers marked in red.
4. **Approve it** on the **Videos** page. That opens its post kit, with the caption, cover image and downloads.
5. **Post it** yourself, or send it to your [TikTok drafts](#tiktok-drafts) and finish it on your phone.

## Stories

### Versions

Edits go into the current version, until it has a video or if it came from a file. After that it never changes, and your next edit starts a new one.

| To | Use |
|---|---|
| Switch between versions | The **Version** button |
| Add JSON as the next version, whatever slug it has | **Version**, then **Import a new version** |
| Show words in red | Type `*word*` in a scene, or click the word under it |
| Tell a story again as another kind | The "…" menu, then **Remix this story** |
| Edit the JSON, with every save a new version | The "…" menu, then **Edit as JSON** |

### Voice presets

A preset is a voice with a name, such as "Bean" or "Narrator, deep". Save one from any voice picker, or on the **Library** page, and choose it for a narrator or a character.

- Change a preset, and every story that uses it changes along. Finished videos stay as they are, and a story that has a video gets a new version.
- When an AI writes a character with the same name as a preset, that character gets its voice. Stories from Telegram only use presets with a free voice.
- Stories keep the voice itself too, so an exported story works without the preset, and deleting one changes no story. Choosing another voice in a story lets go of the preset there.

### Remixes

**Remix this story** has an AI tell a story again as another [kind](#the-ai-prompt), with the same people, voices and look. It's a draft on the **Prompt** page first. Keep it, and it becomes the story's next version, with the same slug. The original is still under **Version**.

### Voiceovers

Every voiceover is kept in `data/voiceovers` with its words, voice and speed, and listed on the **Library** page to play, download or delete. Long stories are spoken in pieces of about half a minute, each saved under a hash of its words, voice and speed. The studio reuses every piece that hasn't changed, so ElevenLabs only charges for what you edit.

To hear one scene, press the play button beside it in the editor. Only the piece that scene is in gets made, and the preview and video then use the same recording. With an ElevenLabs voice, the studio shows the cost and asks first.

### Story writer (optional)

The studio can write stories itself, with a free AI model that runs on this computer. There's no account, key or daily limit, and these stories never leave the computer.

1. Put `STORY_WRITER=on` in `.env`.
2. Stop the studio and run `npm run setup`. It downloads [Ollama](https://ollama.com) and the model into `services/writer`. If it's interrupted, run it again.
3. Start the studio, open the **Prompt** page, type an idea and press **Write it for me**.

Ask for up to three drafts and keep the ones you like. The model plans the story first, then writes it one part at a time. The studio checks the length and format of each part, and has the model fix what's wrong. You can read the finished parts while it writes the rest. Drafts you haven't kept are lost when the studio stops.

| `STORY_WRITER_MODEL` | Download | Good for |
|---|---|---|
| `gemma4:26b`, the usual one | About 20 GB | Better writing. Needs about 16 GB of free memory as well as the graphics card |
| `gemma4:12b` | About 11 GB | Speed. It fits on a 12 GB card, and an RTX 5070 writes a three-part story in about half a minute |

Run setup again after changing the model. Both want an NVIDIA graphics card with about 12 GB, which they free two minutes after they stop writing. Setup can only install the story writer on Linux.

To remove it, take `STORY_WRITER` out of `.env` and delete `services/writer`.

### Claude or Gemini as the story writer (optional)

Claude writes better stories than a model that fits on a home computer, and is paid by use. Google's Gemini has a free plan with a daily limit, but on that plan [Google may use and read what you send](https://aistudio.google.com/docs/terms), and asks you to leave out personal information.

1. Get a key at [platform.claude.com](https://platform.claude.com), and make sure the account has API credits. For Gemini, get one at [Google AI Studio](https://aistudio.google.com/apikey). In a Google project with billing turned on, Gemini costs money.
2. Put the key in `.env` as `ANTHROPIC_API_KEY` or `GEMINI_API_KEY`, then restart the studio.
3. Choose who writes under **Written by**: on the **Prompt** page for your own stories, and in **Settings** for Telegram requests. The choice on the Prompt page also counts for describing pictures.

If the one you chose can't be used, such as when the credits or the free requests run out, the story writer on this computer takes over, and the draft says why. It also takes over when Gemini sends nothing for 45 seconds, or Claude for 90, and for the next 10 minutes after either was too busy. If it declines an idea, nobody else is asked. The idea and the story are sent to Anthropic or Google, including the text of Telegram requests.

### Illustrated stories (optional)

Instead of a clip, a story can have a drawn picture for every moment, made on this computer. It needs an NVIDIA graphics card with 12 GB of memory, and the [story writer](#story-writer-optional), [Claude or Gemini](#claude-or-gemini-as-the-story-writer-optional) to describe the pictures.

1. Run `npm run pictures:setup`. It downloads about 20 GB into `services/images`. If it's interrupted, run it again.
2. Open a story, choose **Illustrated** as its background, and press **Describe the pictures**. They are drawn right after that, at about 7 seconds each on an RTX 5070.
3. Select a scene to change its picture. Edit the description and press **Draw it**, or press **Draw it differently** for another try.

Look through the pictures before you post. Now and then one has an extra paw, or misses the point. Under **Show how everyone looks**, you can change how someone looks in all of them.

A kind of story can have regulars who always look the same: see `## Cast` in [`prompts/styles/bean.md`](prompts/styles/bean.md). What the writer is told about pictures is in [`prompts/pictures.md`](prompts/pictures.md). Pictures are kept in `data/pictures`. The model is [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B), whose Apache 2.0 license allows commercial use. To remove it, delete `services/images/models` and `services/images/.venv`.

### Sound effects

Select a scene in the editor and choose a sound. It plays as the scene starts, or right after its last word. In stories that the studio writes, there's at most one in each part, and only where the line mentions what makes that sound, such as a knock or a crash. Add your own on the **Library** page. There's a starter set of over 40, from thunder and breaking glass to a cat, a gong and a toilet. All of them are free to use without credit: [`SOURCES.md`](assets/sfx-starter/SOURCES.md) says where they come from. `npm run setup` puts them in `assets/sfx`, along with any you deleted.

### Series

In a story's "…" menu, choose **Turn into a series**, then **Start the next episode**. The new story copies the newest episode's voices, characters, background, music, captions and hashtags. The episode number shows under the title.

To have an AI write it, choose the series under **Next episode of** on the **Prompt** page. The prompt then includes the whole latest episode and a line about each earlier one, even if the stories are private.

### Story files

**Import JSON** on the Stories page takes files or pasted text. To keep stories in git instead, put them in `stories/`, one per file:

```json
{
  "slug": "night-light",
  "title": "Night Light",
  "voice": "kokoro:am_onyx",
  "background": "starfield",
  "scenes": [
    { "text": "The station had one rule.", "emphasis": ["one"] },
    { "text": "Never answer the third knock.", "background": "signal" }
  ]
}
```

The `slug` is the story's permanent name, and no two stories can share one. [`stories/europa.json`](stories/europa.json) is a complete example.

```sh
npm run ingest                         # add everything in stories/
npm run ingest -- path/to/story.json   # add only these files
npm run export                         # write every story to stories/, except private ones
```

- A file that says something new becomes the story's next version. One that matches any earlier version changes nothing.
- If any file has a mistake, nothing is added.
- Export skips a file with changes you haven't ingested, so it never overwrites them.
- Turn on **Private** in a story to leave it out of exports, so it doesn't end up in git. It's still in the database and its backups.
- `npm run setup` ingests too, so a story you deleted comes back if its file is still there.

### The AI prompt

Choose a **Kind of story** on the **Prompt** page. It's used for both the story writer and the prompt you copy. Requests from Telegram have their own choice, on the **Settings** page.

| Kind | What you get |
|---|---|
| Any story | Sticks to your idea, in whatever setting and mood it asks for. The usual choice |
| Strange tales | Eerie, wondrous stories with a twist |
| Family drama | Made-up confessions, in the style of Reddit |
| Unhinged drama | A soap opera with no brakes, and a new betrayal every few seconds |
| Psychedelic fever dream | Reality melts, and the narrator still has errands to run |
| Gravity is off | Everyone drifts up towards the ceiling fans, very slowly |
| Bean saves the day | Bean the cat, also known as Benis, and his magic peanut sauce bottle |
| Creepy stories | Quiet horror close to home |
| Absurd comedy | Ridiculous situations, told with a straight face |

Each kind is a file in [`prompts/styles`](prompts/styles). To add your own, copy one, give it a new file name and change its text. Keep its headings and the lines at the top. Under `## Seeds` are the ideas for a `.story` without one. It shows up when you reload the page.

What they share, such as the format and the rules for voices, is in [`prompts/story.md`](prompts/story.md). The `{{...}}` parts are filled in with the kind of story and your idea, voice, backgrounds, sounds and music.

## Videos

To queue many at once, use **Make several videos** on the Stories page. It adds up the ElevenLabs credits first, and skips versions that already have a video.

Each story version gets one quick draft and one full video. To make another, tick **Make another one anyway**. Changing a video's background always makes a new one.

The **Settings** page has:

- **A background for new stories,** for the ones you start and the ones an AI writes for you. New episodes keep the look of their series.
- **Posting channels:** TikTok, YouTube Shorts, Instagram Reels and Facebook Reels, each with its own hashtags. To add one, edit `packages/core/src/channels.ts`.
- **Approve new videos automatically,** to skip that step. Quick drafts are never approved.

## TikTok drafts

The studio can send approved videos to your TikTok inbox, where you add the caption and post. It never posts anything publicly itself.

You need a TikTok developer app, set up once:

1. Create an app at [developers.tiktok.com/apps](https://developers.tiktok.com/apps), with a sandbox that has your account as a target user.
2. Add **Login Kit** for desktop, with the redirect address `http://localhost:*/api/tiktok/callback/`.
3. Add **Content Posting API**, and the scopes `user.info.basic` and `video.upload`.
4. Put the client key and secret in `.env` as `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET`, and restart.
5. On the **Settings** page, press **Connect TikTok**.

Send a part from its post kit, or turn on **Send approved videos to TikTok's drafts automatically**. With **Approve new videos automatically** on as well, finished videos go to your drafts without asking.

- TikTok allows 5 unposted drafts in 24 hours, and each part is one.
- Drafts carry no caption, so copy it from the post kit.
- The studio marks a part as posted once you post it on your phone.
- The connection is kept in `data/accounts`, outside git, the database and its backups. **Disconnect TikTok** removes it.

## Stories from a Telegram chat (optional)

People can ask for a story in a chat with `.story`, through [Sprentor](https://github.com/zxeenu/sprentor). The studio writes it, makes the video and posts it back **as you**, with "🤖 Dave asked for this" above it. **Nobody checks it first.** In [saga mode](#sagas), each request adds an episode to one long story.

1. Set up the [story writer](#story-writer-optional), [Claude](#claude-or-gemini-as-the-story-writer-optional), or both.
2. Create an empty Turso database just for requests. Put it in `.env` as `STORY_EVENTS_URL` and `STORY_EVENTS_TOKEN`, here and in Sprentor.
3. Put `TELEGRAM_API_ID` and `TELEGRAM_API_HASH` from [my.telegram.org](https://my.telegram.org) in `.env`.
4. Run `npm run telegram:login`. It asks for your phone number, the code that arrives in the Telegram app, and your two-step verification password if you have one.
5. Restart the studio, then send `.story` and an idea in a chat only you can see. Let other people use it once the video comes back.

The studio only picks up requests while it's running. The **Requests** page lists everything in that database from the last 30 days, and how far each one got.

- The studio only sends messages. Sprentor reads the chat, and decides who may ask and how often.
- `.story` on its own gets a random kind of story and an idea from that kind's file, one that wasn't used lately. In saga mode, it only gets the idea.
- One story is made at a time. A request that's more than 12 hours old, or the time you choose, is neither made nor posted.
- The AI only gets the text of the request, not who sent it. A name is only in the story if the text mentions it, or the AI makes it up. The caption still says who asked.
- These stories use free voices, are private, and are listed under **From Telegram**. Their videos are never approved automatically, so they don't go to TikTok by themselves.
- If the studio stops while sending, that part isn't sent again, because it may have arrived.
- The login is kept in `data/accounts`, outside git, the database and its backups. **Anyone who has that file can use your Telegram account.** `npm run telegram:login -- --out` logs out.

### Settings for requests

Change these on the **Settings** page. The admin can also do it in a chat, with the name in the second column:

| Setting | `.story-set` | What it does |
|---|---|---|
| Take new requests | `pause`, `resume` | While it's off, requests wait until they are too old |
| Most parts in one video | `parts` | 1 to 4. Each part is posted as its own message |
| How long a part is | `length` | Half a minute to five, or the usual minute and a half. The story is written to fit |
| Cut stories that are too long | `cut` | Leaves scenes out of the middle. With this off, a video can run over |
| How much of a request is used | `letters` | The rest of a longer message is ignored |
| Skip requests older than | `hours` | 12 at most, because Sprentor gives up then |
| Message with a video, and when it doesn't work out | | `{name}` and `{title}` are filled in. They always start with 🤖, because Sprentor knows them by that |
| Written by | `writer` | This computer, Gemini or Claude |
| Kind of story | `kind` | See [the AI prompt](#the-ai-prompt). In a chat, one that doesn't exist is [made up](#made-up-kinds) |
| Chaos | `chaos` | Every request gets a random kind, background, narrator speed and sound effects, whatever else is set. Off by default, for some reason. A saga's next episode keeps the last speed |
| Saga mode | `saga` | See [sagas](#sagas). The switch is on the **Sagas** page |
| Narrator voice | `narrator` | Free voices only |
| Background | `background` | While it's a clip of your own, the story writer won't pick it for other stories. With **Illustrated**, every request gets its own pictures, which takes a few minutes longer |

In a chat:

```
.story-set               shows every setting
.story-set kind          shows what one can be
.story-set kind bean     changes it
```

The studio checks each change, and answers with the new value or with what's allowed. That takes up to about 20 seconds, or longer while it's posting a video. If the studio is off, a change waits for up to an hour, and is then skipped.

### Made-up kinds

`.story-set kind interpretive dance` works, even though there's no such kind. The story writer makes one up, with rules and ideas of its own, and that chat uses it from then on. It takes about ten seconds, and shows up in every list of kinds. It's only kept in memory, so it's gone when the studio restarts, and the chat goes back to the usual kind. Choosing one of the others does that too.

This also means that a typo makes a new kind. Only `.story-set kind chaos` doesn't: it turns on the chaos setting. What the writer is told is in [`prompts/kind.md`](prompts/kind.md).

### Sagas

In saga mode, a chat tells one long story together. Every `.story` adds an episode that knows what happened before, and keeps the people and their voices. It's off until you turn it on, on the **Sagas** page or with `.story-set saga on`.

![The Sagas page, with the lines that three people added to a story about a toaster](docs/sagas.png)

- **Each chat has its own sagas,** and one of them is open. New requests go there. A chat without one starts its own, named after the first request.
- **A saga can start with a context:** people, places, running jokes. Without one it starts empty.
- **An episode only counts if its video is posted.** If that fails, the saga goes on without it.
- **The caption says which one it is,** such as "(Toaster Wars, episode 3)".
- **A remix** throws the whole saga together, in the wrong place and with a stupid rule. The saga itself doesn't change, and every remix is different. It needs two episodes.

| In a chat | What it does |
|---|---|
| `.story remix`, `.story remix NAME` | Makes a remix of the open saga, or of another one from that chat. Anyone can do this, and it counts as one of their stories |
| `.story-set saga` | Shows which one is open |
| `.story-set saga new NAME: CONTEXT` | Starts a saga and opens it. The context is optional, and there's more room for it on the **Sagas** page |
| `.story-set saga load NAME` | Goes on with an older one |
| `.story-set saga list` | Shows all sagas of that chat |
| `.story-set saga undo` | Takes the last line out |
| `.story-set saga rename NAME` | Renames the open one |

`.story-set` is only for the admin. **Remix** on the Sagas page writes a draft to the **Prompt** page instead, so you can read it before anyone else does. What a remix sounds like is in [`prompts/remix.md`](prompts/remix.md). How strongly an episode holds on to the saga is in [`prompts/story.md`](prompts/story.md), between `{{#saga}}` and `{{/saga}}`. Other stories leave those lines out.

The lines of a saga are kept until you delete it, while other requests lose their text after 30 days.

### How requests travel

Sprentor and the studio never talk to each other directly. Each leaves notes for the other in a small database that both can reach, and looks there every 10 seconds. Sprentor writes to the `events` table, and the studio to `updates`. So Sprentor never has to wait for a video, and requests can wait up to 12 hours while the studio is off.

```mermaid
sequenceDiagram
  actor Dave
  participant Sprentor
  participant Events as Events database
  participant Studio
  Dave->>Sprentor: .story and an idea
  Sprentor->>Events: Add the request, good for 12 hours
  Sprentor-->>Dave: 👀
  loop Every 10 seconds
    Studio->>Events: Anything new that hasn't expired?
  end
  Events-->>Studio: Dave's request
  Note over Studio: Claim it, write the story, make the video
  Studio->>Dave: Each part, as a reply to the message
  Studio->>Events: Update: posted, or didn't work
  Events-->>Sprentor: The update
  Sprentor-->>Dave: 👍 or 👎
```

- **Sprentor only adds events, and never changes them.** An event's id comes from its chat and message, so the same message can't be added twice.
- **The studio keeps its progress in its own database**, in the `requests` table. Adding a row there claims the event. Each id fits only once, so a request is never taken on twice.
- **The studio only adds updates**, one for each event at most. Sprentor marks an update as seen before it shows it, so nothing is shown twice.
- **The studio makes both tables**, and deletes what's in them after 30 days.

Each request goes through these states, which the **Requests** page shows. The 12 hours can be less, going by the settings:

```mermaid
stateDiagram-v2
  state "Waiting" as waiting
  state "Writing the story" as writing
  state "Making the video" as making
  state "Posting" as posting
  state "Posted" as done
  state "Didn't work" as failed
  state "Expired" as missed
  state "Too late to post" as expired
  [*] --> waiting: .story
  waiting --> writing: claimed
  waiting --> missed: 12 hours old
  writing --> making: story saved
  writing --> failed: no usable story
  writing --> expired: 12 hours old
  making --> posting: next part is ready
  making --> failed: no video
  making --> expired: 12 hours old
  posting --> making: more to send, or try again
  posting --> done: last part sent
  posting --> failed: may have arrived, or 3 tries
```

| State | In the code | What happens next |
|---|---|---|
| Waiting | No row yet | Claimed when nothing else is being made and requests aren't paused |
| Writing the story | `writing` | Tried up to three times, also after a restart |
| Making the video | `making` | Waits for the video, then sends its parts in order |
| Posting | `posting` | Lasts only while one part is being sent. If Telegram definitely didn't get it, the studio goes back and tries again, up to three times |
| Posted | `done` | Sprentor changes its 👀 to 👍 |
| Didn't work | `failed` | Sprentor shows 👎. If the story or video couldn't be made, the chat also gets a short apology |
| Expired | No row | Sprentor shows 👎. The studio never started on it |
| Too late to post | `expired` | Sprentor shows 👎. A finished video stays in the studio, and parts already sent stay in the chat |

**A part is never sent twice.** If the connection drops or the studio stops in the middle of sending, nobody can tell whether the part arrived. The request then ends as "Didn't work", and the reason is on the Requests page.

## Keeping the database on Turso (optional)

[Turso](https://turso.tech) hosts the stories, versions, video list and settings, so another computer can use them too. Clips, music, voices and videos stay here. The studio then needs the internet to work, and **private stories are copied to Turso as well**.

1. Create a database on Turso, and a token for it that can read and write.
2. Stop the studio. In `.env`, set `DATABASE_URL` to the database's address, which starts with `libsql://`, and `DATABASE_AUTH_TOKEN` to the token.
3. Run `npm run db:to-turso`. It copies everything over, checks the copy and leaves the local file alone.
4. Start the studio.

To go back, remove both settings. The local file is as it was on the day you moved, so restore the newest backup to catch up.

## Backups

While the studio runs, it backs up the database once a day to `data/backups` and keeps the last 7. Restoring and `npm run db:fresh` save a backup first. Make or restore one on the **Settings** page.

> [!IMPORTANT]
> Set `BACKUP_DIR` in `.env` to another drive or a synced folder. Otherwise a broken disk takes the backups too.

Clips, music, voiceovers, pictures and finished videos aren't included. A database on Turso is backed up here in the same way.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts everything, with code changes showing up as you save |
| `npm start` | Starts everything from a finished build |
| `npm run setup` | Installs or repairs everything. Safe to run at any time |
| `npm run setup -- --force` | Reinstalls from scratch and empties the job queue, after asking. Keeps `.env`, the database, media, videos, saved speech, the story writer and the image model |
| `npm run ingest`, `npm run export` | Moves stories between `stories/` and the database |
| `npm run pictures:setup` | Installs what [illustrated stories](#illustrated-stories-optional) need |
| `npm run password:reset` | Forgets the studio's [password](#password), so you can choose a new one |
| `npm run telegram:login` | Logs the studio in to your Telegram account. Add `-- --out` to log out |
| `npm run db:backup`, `npm run db:restore` | Makes a backup, or puts one back |
| `npm run db:fresh` | Empties the database and adds `stories/` again, after a backup and asking. **Stories without a file are not added back** |
| `npm run db:to-turso` | Copies the local database to [Turso](#keeping-the-database-on-turso-optional), after asking |
| `npm run db:studio` | Lets you browse the database |
| `npm test`, `npm run typecheck`, `npm run lint` | Checks the code |
| `npm run format`, `npm run format:check` | Formats the code with Biome, or only checks the formatting |
| `npm run vd -- --help` | Lists commands for making videos without the web page |

### Only checking the code

For a code review, an AI coding agent or a build server, the tests need Node and ffmpeg, but no Docker, `.env`, keys or `npm run setup`:

```sh
sudo apt-get update && sudo apt-get install -y ffmpeg   # Ubuntu or Debian
npm ci
npm run typecheck
npm run lint
npm test
```

If a few tests fail with `spawn ffprobe ENOENT` or `spawnSync ffmpeg ENOENT`, ffmpeg isn't installed. Those failures say nothing about the code.

## Settings in `.env`

Setup creates `.env` from [`.env.example`](.env.example) if there isn't one, and never changes it after that. Every setting is optional. Restart the studio after a change.

The settings are checked when the studio starts. If one isn't right, or its other half is missing, such as `TELEGRAM_API_ID` without `TELEGRAM_API_HASH`, the studio says which and doesn't start. The rules are in [`env-schema.ts`](packages/core/src/env-schema.ts).

| Setting | What it's for |
|---|---|
| `GUEST_MODE` | `on` opens the studio without its [password](#password) |
| `ELEVENLABS_API_KEY` | ElevenLabs voices. See [which permissions the key needs](#elevenlabs-voices-optional) |
| `ELEVENLABS_MODEL` | A different ElevenLabs model |
| `ANTHROPIC_API_KEY` | Lets [Claude write stories](#claude-or-gemini-as-the-story-writer-optional) |
| `GEMINI_API_KEY` | Lets [Gemini write stories](#claude-or-gemini-as-the-story-writer-optional) |
| `STORY_WRITER` | `on` turns on the [story writer](#story-writer-optional) |
| `STORY_WRITER_MODEL` | A different model for it. Usually `gemma4:26b` |
| `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET` | Sending [TikTok drafts](#tiktok-drafts) |
| `STORY_EVENTS_URL`, `STORY_EVENTS_TOKEN` | A separate Turso database for [requests from Telegram](#stories-from-a-telegram-chat-optional) |
| `TELEGRAM_API_ID`, `TELEGRAM_API_HASH` | Posting those videos to Telegram as you |
| `BACKUP_DIR` | Where backups go |
| `DATABASE_URL`, `DATABASE_AUTH_TOKEN` | A hosted Turso database instead of the local file. Clips and videos stay on this computer |

## How it works

```mermaid
flowchart LR
  A[Story] --> B[Voice] --> C[Timing]
  A -->|Illustrated| P[Pictures] --> C
  C --> D[Render part 1] --> F[Save]
  C --> E[Render part 2] --> F
  F --> G[Your approval] --> H[Post kit]
  F -->|Asked for in Telegram| I[Back to the chat]
```

From voice to saving, each step is its own job, so a failure only repeats that step. The terminal where the studio runs shows each step, and a line with `WARNING` when something goes wrong, takes long or is tried again. It leaves out who asked for a story and what they wrote. [Remotion](https://remotion.dev) draws the videos, [BullMQ](https://bullmq.io) runs the jobs, and [Drizzle](https://orm.drizzle.team) talks to the SQLite database.

| Folder | What's in it |
|---|---|
| `apps/studio` | The web page and its server |
| `apps/cli` | The command line, and the worker that makes videos |
| `packages/core` | The story format, splitting into parts, voices, channels and the rules for `.env` |
| `packages/video` | How the videos look |
| `packages/pipeline` | The jobs, and everything that talks to an AI, Telegram or TikTok |
| `packages/db` | The database, with its queries in `src/index.ts`, `requests.ts`, `sagas.ts` and `events.ts` |
| `services/tts` | The Kokoro speech service |
| `services/writer` | The story writer, once setup has downloaded it |
| `services/images` | What draws the pictures |
| `prompts` | What the AIs are told: the kinds of story, the format, remixes and the pictures |
| `assets` | Your clips and music |
| `docs` | The pictures on this page |
| `data`, `out/ready` | The database, voiceovers, pictures, saved logins and finished videos |

**To change the database,** edit `packages/db/src/schema.ts` and run `npm run db:generate -- --name what-changed`. Setup, `npm run dev` and `npm start` apply it. For the story events database, edit `events-schema.ts` and run `npm run db:generate:events -- --name what-changed`.

What's planned is in [`TODO.md`](TODO.md).
