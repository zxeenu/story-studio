import { Alert, Button, PasswordInput, Text } from "@mantine/core";
import { Player } from "@remotion/player";
import { FPS, HEIGHT, type PartProps, WIDTH } from "@vd/video";
import { StoryPart } from "@vd/video/player";
import { useEffect, useState } from "react";
import type { Access } from "../auth";
import { api } from "./api";

/** What someone typed, and the video that came of it. Written and drawn by the studio, and nobody's real neighbour. */
const IDEA = "my neighbour never gave our ladder back";
const SCENES = [
  {
    picture: "/landing/hedge.jpg",
    text: "My neighbour borrowed our ladder nine years ago, and never gave it back.",
    red: "nine",
  },
  { picture: "/landing/window.jpg", text: "Last night, it was leaning right under my window.", red: "window." },
  {
    picture: "/landing/curtains.jpg",
    text: "'I bring it back every night,' he said. 'You keep closing the curtains.'",
    red: "every",
  },
];
/** Timed like a calm narrator, with a breath after every sentence. */
const VIDEO = (() => {
  const words: PartProps["words"] = [];
  const scenes: PartProps["scenes"] = [];
  let at = 0.4;
  SCENES.forEach(({ picture, text, red }, move) => {
    const start = move ? at - 0.3 : 0;
    for (const word of text.split(" ")) {
      const end = at + 0.16 + word.length * 0.04;
      words.push({ text: word, start: at, end, emphasis: word === red });
      at = end + (/[.]'?$/.test(word) ? 0.65 : /,'?$/.test(word) ? 0.25 : 0.03);
    }
    scenes.push({ start, end: at, background: picture, move });
  });
  return { words, scenes: scenes.map((s, i) => ({ ...s, end: scenes[i + 1]?.start ?? at + 0.8 })), duration: at + 0.8 };
})();
const PART: PartProps = {
  title: "The Ladder",
  part: 1,
  total: 1,
  speech: [],
  captionsLow: true,
  cardAt: null,
  music: null,
  showSafeZones: false,
  ...VIDEO,
};
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = { access: Access | null; error: string | null; onEnter: () => Promise<void> };
/** The only page that anyone can see. */
export default function Landing({ access, error, onEnter }: Props) {
  return (
    <div className="landing">
      <header>
        <span className="brand">Story studio</span>
        <a href="https://github.com/zxeenu/story-studio">The code on GitHub</a>
      </header>
      <main>
        <div className="landing-words">
          <h1>
            <span className="landing-line">One line in.</span>{" "}
            <span className="landing-line">A finished video out.</span>
          </h1>
          <p className="landing-passion">Bullshit used to take talent. Now it's for everyone.</p>
          <p className="landing-lead">
            Story studio writes the story, reads it aloud, draws the pictures and puts every word on screen as it's
            said. Someone typed this:
          </p>
          <p className="landing-idea">{IDEA}</p>
          <Enter access={access} error={error} onEnter={onEnter} />
        </div>
        <div className="landing-phone">
          <Player
            component={StoryPart}
            inputProps={PART}
            durationInFrames={Math.ceil(VIDEO.duration * FPS)}
            compositionWidth={WIDTH}
            compositionHeight={HEIGHT}
            fps={FPS}
            autoPlay={!calm}
            controls={calm}
            initialFrame={calm ? 60 : 0}
            loop
            initiallyMuted
            clickToPlay={false}
            numberOfSharedAudioTags={0}
            acknowledgeRemotionLicense
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      </main>
      <section className="landing-steps" aria-labelledby="how">
        <h2 id="how">What happens in between</h2>
        <ol>
          <li>
            <b>It's written.</b> An AI plans the ending first, then writes the story to fit the length you chose.
          </li>
          <li>
            <b>It's read aloud.</b> A narrator tells it, and everyone in it can have a voice of their own.
          </li>
          <li>
            <b>It's drawn.</b> Each moment gets its own picture, with the same people in all of them.
          </li>
          <li>
            <b>It's put together.</b> Captions, music and sound effects land on the right word, in a video made for
            phones.
          </li>
        </ol>
      </section>
      <section className="landing-why" aria-labelledby="why">
        <h2 id="why">Why does this exist?</h2>
        <p>
          Why does anything? The universe went nearly fourteen billion years without a video about a stolen ladder, and
          it was doing fine. Then people showed up with free will, and nobody told them what it was for.
        </p>
        <p>We think it was for this.</p>
      </section>
      <footer>
        It runs on one computer at home. What's made here belongs to whoever has the password. <Processing />
      </footer>
    </div>
  );
}

/** The only lie on this page. It has nothing to do with what the studio is doing. */
function Processing() {
  const [stories, setStories] = useState(0);
  useEffect(() => {
    // Zero for a while, 47 for a moment, and back as if nothing happened.
    const timer = setTimeout(() => setStories(stories ? 0 : 47), stories ? 1300 : 9000 + Math.random() * 20_000);
    return () => clearTimeout(timer);
  }, [stories]);
  return <span>Currently processing {stories} stories.</span>;
}

/** The way in: a password to type, or to choose on the very first visit. */
function Enter({ access, error, onEnter }: Props) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState<string | null>(null);
  if (!access) return <Alert color="yellow">{error}</Alert>;
  if (access.state === "in")
    return (
      <Button component="a" href="#/stories" size="lg" className="landing-button">
        Open the studio
      </Button>
    );
  const first = access.state === "new";
  const go = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setWrong(null);
    try {
      await (first ? api.choosePassword(text) : api.logIn(text));
      if (location.hash === "#/welcome") location.hash = "/stories";
      await onEnter();
    } catch (problem) {
      setWrong((problem as Error).message);
      setBusy(false);
    }
  };
  return (
    <form onSubmit={go} className="landing-enter">
      {/* Password managers want to know whose it is. */}
      <input type="text" name="username" autoComplete="username" value="studio" readOnly hidden />
      <PasswordInput
        size="md"
        label={first ? "Choose a password" : "Password"}
        description={first ? "At least 8 characters. From now on, the studio only opens with it." : undefined}
        autoComplete={first ? "new-password" : "current-password"}
        error={wrong}
        value={text}
        onChange={(e) => setText(e.currentTarget.value)}
      />
      <Button
        type="submit"
        size="md"
        loading={busy}
        disabled={first ? text.length < 8 : !text}
        className="landing-button"
      >
        {first ? "Set it and open the studio" : "Log in"}
      </Button>
      {first ? null : (
        <Text size="sm" className="landing-note">
          This studio is private. Without the password, this page is all there is to see.
        </Text>
      )}
    </form>
  );
}
