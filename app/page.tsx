import SceneLoader from "@/components/SceneLoader";
import Studio from "@/components/Studio";
import InfoBadge from "@/components/InfoBadge";

const FEATURES = [
  { k: "Reads like a person", v: "Breaths at commas, falls at full stops, rises on questions, and pauses where a human would." },
  { k: "Hindi, English, Hinglish", v: "Mix languages freely in one script. Narrato detects the language automatically." },
  { k: "You direct the delivery", v: "Choose calm, natural or expressive. Add [pause 2s] wherever you want a beat." },
  { k: "Studio-grade export", v: "Smooth joins, even loudness, and a choice of 192 kbps MP3 or lossless 48 kHz WAV." },
];

const STEPS = [
  { n: "Write", d: "Paste your script. Use commas, blank lines and [pause] to shape the rhythm." },
  { n: "Cast", d: "Pick the engine, a male or female voice, and how expressive it should be." },
  { n: "Generate", d: "Every sentence is voiced, then mastered with exact pauses and even volume." },
  { n: "Download", d: "Preview it, then save as MP3 or WAV in one tap." },
];

export default function Home() {
  return (
    <>
      <SceneLoader />
      <InfoBadge />
      <div className="page">
        <header className="nav">
          <a href="#" className="logo">
            <span className="mark" aria-hidden />
            Narrato
          </a>
          <nav>
            <a href="#features">Features</a>
            <a href="#how">How it works</a>
            <a href="#studio" className="cta">Open studio</a>
          </nav>
        </header>

        <section className="hero">
          <p className="kicker">AI voice studio · हिंदी · English · Hinglish</p>
          <h1>
            Your script,
            <br />
            <span>spoken like a human.</span>
          </h1>
          <p className="lede">
            Narrato doesn&apos;t just read your words. It pauses, breathes and changes its tone like a real narrator, and hands you a studio-ready file.
          </p>
        </section>

        <Studio />

        <section className="features" id="features">
          {FEATURES.map((f) => (
            <div key={f.k} className="feature">
              <h3>{f.k}</h3>
              <p>{f.v}</p>
            </div>
          ))}
        </section>

        <section className="how" id="how">
          <h2>From text to voice in four steps</h2>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.n}>
                <span className="num">{i + 1}</span>
                <b>{s.n}</b>
                <p>{s.d}</p>
              </li>
            ))}
          </ol>
        </section>

        <footer className="foot">
          <span>Narrato · AI voice studio</span>
          <span>Voices are AI-generated. Don&apos;t imitate real people without consent.</span>
        </footer>
      </div>
    </>
  );
}
