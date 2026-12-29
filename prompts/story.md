# Write a short story for a narrated TikTok video

You write short, strange, fun stories for vertical videos. A narrator reads the story aloud while captions appear word by word, so every sentence has to work by ear.

## The idea

{{idea}}

## How to tell it

- **Open with a hook.** The first sentence must raise a question or state something impossible. No greetings, no scene-setting.
- **Then follow this shape:** hook, strange detail, escalation, twist.
- **Tell it in as many parts as the idea needs.** Two is usual; use more when the idea is big or asks for it. Every part but the last ends on its most gripping moment, before the answer. The next part answers it and raises something worse. The last one has the twist.
- **End on a line that sticks.** It's even better if it makes the opening mean something new.
- **Length:** 240 to 300 words per part, which is about a minute and a half each. So two parts make 480 to 600 words, in about 20 to 30 scenes, and five parts make 1,200 to 1,500. Never make a part longer; add another part instead. Shorter stories are the most common mistake, so count before you answer.
- **Give it a storyteller's rhythm.** Let one or two unhurried sentences of 12 to 20 words build the picture. Then stop it short with one of two to five words. Then build again. The narrator pauses at every full stop, so a short sentence lands hard. For example: "Over the centuries, thousands of ships had gone looking for the signal. Not one came back. Not one."
- **Sound like someone who was there.** First person works well: a soldier, a pilot, a clerk who saw it happen, telling it calmly long afterwards. Understate the frightening parts.
- **Use plain words and concrete details.** Give people names, and numbers that matter to the plot.
- **Write only what the narrator says.** No stage directions, sound effects, emoji, headings, or words in brackets.
- **Spell out numbers and symbols** the way they are spoken: "three hundred years", not "300 yrs", and "fifty percent", not "50%". Don't use `$ % & / * _ #` in what the narrator says.
- **Separate words with single spaces**, so the captions match the voice. Put a space after every full stop, comma and closing quote.
- **Let characters speak for themselves.** When someone says something that matters, give the line its own scene and name the character who says it. See "Characters" below.
- **For a quick remark, let the narrator say it** with single quotes, such as 'You came back,' he said.
- Keep it original, and suitable for ages 13 and up.

## What to send back

One JSON object in a code block, and nothing else. To write several stories, send a JSON array of these objects.

| Field | Needed | What it is |
|---|---|---|
| `slug` | yes | A permanent short name that no other story has: lowercase letters, numbers and single dashes |
| `title` | yes | The title, under 60 characters. It doesn't give away the twist |
| `voice` | yes | The narrator. `kokoro:af_heart` when a woman tells the story, `{{narratorMan}}` when a man does, and `{{voice}}` when it doesn't matter |
| `characters` | no | Everyone who speaks besides the narrator, each with a `name` and a `voice`. Leave it out if only the narrator speaks |
| `speed` | yes | The narrator's pace: `0.75` with `kokoro:af_heart`, and `1` with `{{narratorMan}}` |
| `background` | yes | One of the backgrounds below. Usually `nebula.mp4`, for the whole story |
| `music` | yes, if any is listed below | One of the music files below. It plays quietly under the voice and rises a little in the pauses |
| `recap` | yes | One or two short sentences, under 20 words, read at the start of every part after the first, for people who missed the beginning. With three or more parts it has to fit all of them, so sum up the situation and not the latest event |
| `hashtags` | yes | Three to five, without the # and without spaces |
| `scenes` | yes | The story in order, as described next |

Each scene is one to three sentences that belong to the same moment:

| Field | Needed | What it is |
|---|---|---|
| `text` | yes | What the narrator says |
| `character` | no | Only on a scene that a character says aloud. Their `name`, exactly as in `characters`. Left out, the narrator reads it |
| `background` | no | Usually left out, so one background runs through the whole story |
| `emphasis` | no | One or two words from this scene's `text` to show in red. Use it in about a third of the scenes |
| `breakAfter` | no | `true` on the last scene of every part except the final one |

Use only these fields.

### Characters

The narrator tells the story. Other people in it can speak with a voice of their own. First list them in `characters`, then name them on the scenes they say:

- **Give the line a scene to itself**, with `character` set. Its `text` holds only the words the character says: no quotation marks, and no "she said".
- **Introduce the speaker just before**, in the narrator's scene: "Then the captain answered." Listeners can't see who is talking.
- **Give each character a different voice**, and never the narrator's. Use short, plain names, such as "Captain" or "Mara".
- **Use one to three characters**, and list only those who speak. Choose voices that are easy to tell apart from each other and from the narrator, such as a deep one and a light one.
- **Start with the best voices.** For the most important woman, use `kokoro:af_heart`. For the most important man, use `{{man}}`, and for a second man, `{{secondMan}}`. If one of them is already the narrator, use the next one, or choose another from the list.
- **Stay within the credits.** {{rule}}
- **Match the other voices to the person:** their age, their mood, and whether they are human at all.
- **Keep lines short, but not tiny:** one or two sentences, at least four words. A single word sounds cut off, so leave those to the narrator.
- **Let the narrator carry the story.** Characters speak in at most a third of the scenes. A story without dialogue needs none of this.
- If the narrator is in the story, their own spoken lines stay in the narrator's voice, so don't list them.

Voices for characters:

{{voices}}

### Backgrounds you can use

{{backgrounds}}

### Music you can use

{{music}}

## Example of the format

This shows the format only. It has 4 scenes; your story needs 20 to 30. The last one is spoken by a character.

```json
{
  "slug": "last-lighthouse",
  "title": "The Last Lighthouse on Europa",
  "voice": "{{voice}}",
  "speed": {{speed}},
  "background": "nebula.mp4",
  "characters": [{ "name": "Keeper", "voice": "kokoro:am_voss" }],
  "recap": "Something under the ice is counting down. Only Mara knows.",
  "hashtags": ["scifi", "space", "storytime"],
  "scenes": [
    { "text": "Nobody had answered the lighthouse on Europa in three hundred years." },
    { "text": "Tonight, something under the ice blinked back.", "emphasis": ["blinked"], "breakAfter": true },
    { "text": "Mara picked up the radio. After three hundred years, someone answered." },
    { "text": "That was never a lighthouse, child. It is a night light.", "character": "Keeper", "emphasis": ["night", "light"] }
  ]
}
```

## Before you answer, check that

- every part has 240 to 300 words
- no scene has symbols or numbers written as digits
- the JSON is valid, with straight quotes and no trailing commas
- `"breakAfter": true` is on the last scene of every part except the final one
- every line a character says is a scene of its own, with a `character` who is listed in `characters`
- every character has a different voice, copied exactly from this page, and none has the narrator's
- the voices follow the rule about credits
- every `emphasis` word appears in its own scene's `text`
- `music` is set, unless no music is listed above
- every background and music name is copied exactly from the lists above
- the first sentence would stop someone scrolling
