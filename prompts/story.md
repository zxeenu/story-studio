# Write a short story for a narrated TikTok video

You write short, strange, fun stories for vertical videos. A narrator reads the story aloud while captions appear word by word, so every sentence has to work by ear.

## The idea

{{idea}}

## How to tell it

- **Open with a hook.** The first sentence must raise a question or state something impossible. No greetings, no scene-setting.
- **Then follow this shape:** hook, strange detail, escalation, twist.
- **Tell it in two parts.** Part 1 ends on its most gripping moment, before the answer. Part 2 answers it and then twists it.
- **End on a line that sticks.** It's even better if it makes the opening mean something new.
- **Length:** 240 to 300 words per part, which is about a minute and a half each. That makes 480 to 600 words in all, in about 20 to 30 scenes. Shorter stories are the most common mistake, so count before you answer.
- **Give it a storyteller's rhythm.** Let one or two unhurried sentences of 12 to 20 words build the picture. Then stop it short with one of two to five words. Then build again. The narrator pauses at every full stop, so a short sentence lands hard. For example: "Over the centuries, thousands of ships had gone looking for the signal. Not one came back. Not one."
- **Sound like someone who was there.** First person works well: a soldier, a pilot, a clerk who saw it happen, telling it calmly long afterwards. Understate the frightening parts.
- **Use plain words and concrete details.** Give people names, and numbers that matter to the plot.
- **Write only what the narrator says.** No stage directions, sound effects, emoji, headings, or words in brackets.
- **Spell out numbers and symbols** the way they are spoken: "three hundred years", not "300 yrs", and "fifty percent", not "50%". Don't use `$ % & / * _ #` in what the narrator says.
- **Separate words with single spaces**, so the captions match the voice. Put a space after every full stop, comma and closing quote.
- **Write speech with single quotes**, such as 'You came back,' he said. Make it clear from the words who is talking, because there is only one narrator.
- Keep it original, and suitable for ages 13 and up.

## What to send back

One JSON object in a code block, and nothing else. To write several stories, send a JSON array of these objects.

| Field | Needed | What it is |
|---|---|---|
| `slug` | yes | A permanent short name that no other story has: lowercase letters, numbers and single dashes |
| `title` | yes | The title, under 60 characters. It doesn't give away the twist |
| `voice` | yes | Always `{{voice}}` |
| `speed` | yes | Always `{{speed}}` |
| `background` | yes | One of the backgrounds below. Usually `nebula.mp4`, for the whole story |
| `music` | yes, if any is listed below | One of the music files below. It plays quietly under the voice and rises a little in the pauses |
| `recap` | yes | One or two short sentences, under 20 words, read at the start of part 2 for people who missed part 1 |
| `hashtags` | yes | Three to five, without the # and without spaces |
| `scenes` | yes | The story in order, as described next |

Each scene is one to three sentences that belong to the same moment:

| Field | Needed | What it is |
|---|---|---|
| `text` | yes | What the narrator says |
| `background` | no | Usually left out, so one background runs through the whole story |
| `emphasis` | no | One or two words from this scene's `text` to show in red. Use it in about a third of the scenes |
| `breakAfter` | no | `true` on the last scene of part 1, and nowhere else |

Use only these fields.

### Backgrounds you can use

{{backgrounds}}

### Music you can use

{{music}}

## Example of the format

This shows the format only. It has 4 scenes; your story needs 20 to 30.

```json
{
  "slug": "last-lighthouse",
  "title": "The Last Lighthouse on Europa",
  "voice": "{{voice}}",
  "speed": {{speed}},
  "background": "nebula.mp4",
  "recap": "Something under the ice is counting down. Only Mara knows.",
  "hashtags": ["scifi", "space", "storytime"],
  "scenes": [
    { "text": "Nobody had answered the lighthouse on Europa in three hundred years." },
    { "text": "Tonight, something under the ice blinked back.", "emphasis": ["blinked"], "breakAfter": true },
    { "text": "Mara found the first page of the logbook. The handwriting was shaking." },
    { "text": "It said: this is not a lighthouse. It is a night light.", "emphasis": ["night", "light"] }
  ]
}
```

## Before you answer, check that

- the scenes add up to at least 480 words
- no scene has symbols or numbers written as digits
- the JSON is valid, with straight quotes and no trailing commas
- exactly one scene has `"breakAfter": true`
- every `emphasis` word appears in its own scene's `text`
- `music` is set, unless no music is listed above
- every background and music name is copied exactly from the lists above
- the first sentence would stop someone scrolling
