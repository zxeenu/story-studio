# Write a short story for a narrated TikTok video

{{who}} A narrator reads the story aloud while captions appear word by word. People can't reread a line, and they can swipe away at any second, so every sentence has to work by ear and earn the next one.

## The idea

{{idea}}

This is what the story is about. It decides the place, the people and the mood. Everything below is about how to tell it, and never a reason to change it or to move it somewhere else.
{{series}}

## Plan it first

Work this out before you write, and leave it out of your answer:

{{plan}}
{{#saga}}
- **What carries over.** This is an episode of a saga, and the saga counts as part of the idea. Before anything else, choose from "The saga" above: two people or things from earlier that the new idea runs into, what each of them wants now because of what happened to them, and one thing left unfinished that gets worse. If the plan would still work with the earlier episodes taken away, it's the wrong plan.
- **What changes for good.** By the end, something in this world is different from before, so the next episode has something to start from.
{{/saga}}
- **The voice.** The narrator's voice comes from the table below, and it sets how long each part is.
- **The parts.** Two is usual; use more when the idea is big or asks for it. Choose the moment each part stops on: a question the listener needs answered, just before the answer.

Choose the narrator from these. Some voices read much faster than others, so the length goes with the voice:

| Who tells it | `voice` | `speed` | Words in each part |
|---|---|---|---|
{{narrators}}

## How to tell it

{{telling}}
{{#saga}}
- **Let the past cause trouble.** The new idea arrives in a world that is already in a mess. People act on what was done to them earlier, hold grudges, and use what they won or lost.
- **Bring someone back early.** Someone or something from an earlier episode is there by the third scene, and still matters in the last one. Say who they are in a few words, for people who are new.
- **Mention the past in passing**, as something everybody there remembers, in half a sentence. Never retell an episode, and never say "episode", "saga" or "last time".
- **Keep names exactly as they were.** Fresh names are only for new people.
{{/saga}}
- **Keep it moving.** Every three or four scenes, something changes: a new fact, a worse problem, a wrong guess. Cut any scene that only describes.
- **Make each part work alone.** Part two and later start with the recap, so go straight into the action after it. Answer the question the last part stopped on, then raise something worse.
- **Keep each part inside its word count.** Aim for the middle, count before you answer, and add a part instead of making one longer.
- **Vary the rhythm.** Let one or two unhurried sentences of 12 to 20 words build the picture, then stop it short with one of two to five words. The narrator pauses at every full stop, so a short sentence lands hard. Save that for the moments that matter: if every scene ends that way, none of them land.
- **Be specific.** Use plain words, things you can see and touch, and numbers that matter to the plot. One odd, exact detail beats three adjectives.
- **Choose fresh names** that suit the place and time. Skip the ones AI stories always use, such as Mara, Mina, Elara, Elias and Tomas.
- **Don't borrow from this page.** Its examples show the format and are not material for your story.
- Keep it original, and suitable for ages 13 and up.

## Writing for the voice

The words are read exactly as written, and the captions are matched to them one by one.

- **Write only what is said.** No stage directions, sound effects, emoji, headings, or words in brackets.
- **Spell out numbers and symbols** the way they are spoken: "three hundred years", not "300 yrs", and "fifty percent", not "50%". Don't use `$ % & / * _ #`.
- **Use full stops and commas for pauses**, not dashes or three dots. Don't write words in capitals to stress them; use `emphasis`.
- **Separate words with single spaces.** Put a space after every full stop, comma and closing quote.
- **Let characters speak for themselves.** When someone says something that matters, give the line its own scene and name the character who says it. See "Characters" below.
- **For a quick remark, let the narrator say it** with single quotes, such as 'You came back,' he said.

## What to send back

One JSON object in a code block, and nothing else. To write several stories, send a JSON array of these objects.

| Field | Needed | What it is |
|---|---|---|
| `slug` | yes | A permanent short name that no other story has: lowercase letters, numbers and single dashes |
| `title` | yes | The title, under 60 characters. It is on screen the whole time, so make people curious and don't give away the twist |
| `voice` | yes | The narrator, copied from the table above |
| `characters` | no | Everyone who speaks besides the narrator, each with a `name` and a `voice`. Leave it out if only the narrator speaks |
| `speed` | yes | The number next to that voice in the table above |
| `background` | yes | One of the backgrounds below. Usually `nebula.mp4`, for the whole story |
| `music` | yes, if any is listed below | One of the music files below. It plays quietly under the voice and rises a little in the pauses |
| `recap` | yes | One or two short sentences, under 20 words, that the narrator reads at the start of every part after the first, for people who missed the beginning. Tell it as the narrator does: if they say "I", so does the recap. With three or more parts, all of them get the same recap, so sum up the situation and give away nothing that comes later |
| `hashtags` | yes | Three to five, without the # and without spaces |
| `scenes` | yes | The story in order, as described next |

Each scene is one to three sentences that belong to the same moment, about 20 words on average:

| Field | Needed | What it is |
|---|---|---|
| `text` | yes | What the narrator says |
| `character` | no | Only on a scene that a character says aloud. Their `name`, exactly as in `characters`. Left out, the narrator reads it |
| `background` | no | Usually left out, so one background runs through the whole story |
| `sound` | no | One of the sounds below, only when the line mentions what makes it. See "Sounds" |
| `soundAt` | no | `"end"` to play the sound just after the scene's last word. Left out, it plays as the scene starts |
| `emphasis` | no | One or two words from this scene's `text` to show in red: the words that turn the story. Use it in about a third of the scenes |
| `breakAfter` | no | `true` on the last scene of every part except the final one. A card announcing the next part follows straight after |

Use only these fields.

### Characters

The narrator tells the story. Other people in it can speak with a voice of their own. First list them in `characters`, then name them on the scenes they say:

- **Give the line a scene to itself**, with `character` set. Its `text` holds only the words the character says: no quotation marks, and no "she said".
- **Introduce the speaker just before**, in the narrator's scene: "Then the captain answered." Listeners can't see who is talking.
- **Give each character a different voice**, and never the narrator's. Use short, plain names, such as "Captain" or "Grandma".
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

### Sounds

Most parts need none, and no part has more than one. Use a sound only when the narrator names something loud that makes exactly that sound: a crash, a knock at the door, a bell. Never use one for a mood, a feeling or a twist, and never on a line that a character says. With `"soundAt": "end"` it plays after the line has been said.

{{sounds}}

### Music you can use

{{music}}

## Example of the format

This shows the format only, with 4 short scenes. Your story needs far more, enough to reach the word count of every part. The last scene is spoken by a character.

```json
{
  "slug": "neighbours-ladder",
  "title": "My Neighbour Never Returned the Ladder",
  "voice": "{{voice}}",
  "speed": {{speed}},
  "background": "nebula.mp4",
  "characters": [{ "name": "Neighbour", "voice": "kokoro:am_voss" }],
  "recap": "My neighbour borrowed a ladder nine years ago. Tonight I saw it again.",
  "hashtags": ["neighbours", "secrets", "storytime"],
  "scenes": [
    { "text": "My neighbour borrowed our ladder nine years ago, and never gave it back." },
    { "text": "Tonight it was leaning against my bedroom window.", "emphasis": ["window"], "breakAfter": true },
    { "text": "I went down in my slippers. He was already standing on the third step." },
    { "text": "I have been bringing it back every night. You keep closing the curtains.", "character": "Neighbour", "emphasis": ["every", "night"] }
  ]
}
```

## Before you answer, check that

- every part has the number of words its narrator needs
- the first sentence is under 15 words and would stop someone scrolling
- each part except the last stops on a question the next one answers
{{#saga}}
- two people or things from earlier episodes do something that matters, because of what happened to them before
- nothing contradicts the saga, and nothing in it is retold
{{/saga}}
- the recap is told by the same narrator, as "I" if the story is, and gives nothing away
- no scene has symbols, dashes used as pauses, or numbers written as digits
- the JSON is valid, with straight quotes and no trailing commas
- `"breakAfter": true` is on the last scene of every part except the final one
- every line a character says is a scene of its own, with a `character` who is listed in `characters`
- every character has a different voice, copied exactly from this page, and none has the narrator's
- the voices follow the rule about credits
- every `emphasis` word appears in its own scene's `text`
- `music` is set, unless no music is listed above
- every background, sound and music name is copied exactly from the lists above
