"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DELIVERY, PROVIDERS, VOICES, type AudioFormat, type Delivery, type Gender, type Provider, type Voice } from "@/lib/voices";
import { estimateSeconds, formatTime, planScript, resolveLang, RHYTHMS, scriptMix, type LangMode, type Rhythm } from "@/lib/text";
import { decodeToPcm, encodeMp3, encodeWav, master, trimSilence, type Part } from "@/lib/audio";
import { bus } from "@/lib/audioBus";
import Player from "./Player";

const MAX_SCRIPT = 12000; // ≈ 14 minutes of audio; keeps memory safe on phones

const SAMPLES: { label: string; text: string }[] = [
  {
    label: "Hindi",
    text: "नमस्ते दोस्तों! आज हम बात करेंगे एक ऐसी तकनीक की, जो आपकी लिखी हुई स्क्रिप्ट को कुछ ही सेकंड में, इंसान जैसी आवाज़ में बदल देती है।\n\nसोचिए... [pause] अब आपको माइक, स्टूडियो या रिकॉर्डिंग की ज़रूरत ही नहीं। तो चलिए, शुरू करते हैं।",
  },
  {
    label: "English",
    text: "Every great video starts with a great voice.\n\nBut here's the thing — most AI voices sound like they're reading a list. [pause] Narrato is different. It breathes, it pauses, and it actually sounds like someone telling you a story.",
  },
  {
    label: "Hinglish",
    text: "दोस्तों, आज का topic बहुत interesting है। हम देखेंगे कि AI voice technology आखिर काम कैसे करती है?\n\nऔर सबसे important बात... [pause] आप इसे अपने YouTube videos के लिए, बिल्कुल free में, कैसे use कर सकते हैं।",
  },
];

interface Take {
  id: number;
  provider: Provider;
  url: string;
  name: string;
  voice: string;
  format: AudioFormat;
}

type Status = "idle" | "voicing" | "mastering" | "done" | "error";

export default function Studio() {
  const [text, setText] = useState(SAMPLES[2].text);
  const [langMode, setLangMode] = useState<LangMode>("auto");
  const [provider, setProvider] = useState<Provider>("sarvam");
  const [gender, setGender] = useState<Gender>("female");
  const [voice, setVoice] = useState("ishita");
  const [delivery, setDelivery] = useState<Delivery>("natural");
  const [rhythm, setRhythm] = useState<Rhythm>("natural");
  const [pace, setPace] = useState(1);
  const [format, setFormat] = useState<AudioFormat>("mp3");
  const [status, setStatus] = useState<Status>("idle");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [takes, setTakes] = useState<Take[]>([]);
  const [active, setActive] = useState<Take | null>(null);
  const [config, setConfig] = useState<{ providers: Record<Provider, boolean>; accessCodeRequired: boolean; ownerCodeEnabled: boolean } | null>(null);
  const [accessCode, setAccessCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [usage, setUsage] = useState<{ owner: boolean; userUsed: number; userLimit: number; siteUsed: number; siteLimit: number } | null>(null);
  const [accountVoices, setAccountVoices] = useState<Voice[] | null>(null);
  const [previewing, setPreviewing] = useState("");
  const abort = useRef<AbortController | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const previewEl = useRef<HTMLAudioElement | null>(null);

  // Restore the unsent draft and access code (convenience only).
  useEffect(() => {
    try {
      const d = localStorage.getItem("narrato:draft");
      if (d) setText(d);
      const c = sessionStorage.getItem("narrato:code");
      if (c) setAccessCode(c);
    } catch {}
    fetch("/api/config")
      .then((r) => r.json())
      .then((c) => {
        setConfig(c);
        if (!c.providers.sarvam && c.providers.elevenlabs) setProvider("elevenlabs");
        // Load the real voices from the ElevenLabs account.
        if (c.providers.elevenlabs) {
          fetch("/api/voices")
            .then((r) => r.json())
            .then((j: { voices: Voice[] }) => j.voices?.length && setAccountVoices(j.voices))
            .catch(() => {});
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem("narrato:draft", text);
      } catch {}
    }, 400);
    return () => clearTimeout(t);
  }, [text]);

  const refreshUsage = useCallback(async (p: Provider, code: string) => {
    try {
      const r = await fetch(`/api/usage?provider=${p}`, { headers: { "x-access-code": code }, cache: "no-store" });
      if (r.ok) setUsage(await r.json());
    } catch {}
  }, []);

  // Refresh today's quota when the engine or code changes (debounced for typing).
  useEffect(() => {
    const t = setTimeout(() => refreshUsage(provider, accessCode), 300);
    return () => clearTimeout(t);
  }, [provider, accessCode, refreshUsage]);

  const voicesFor = useCallback(
    (p: Provider): Voice[] => (p === "elevenlabs" && accountVoices?.length ? accountVoices : VOICES[p]),
    [accountVoices],
  );
  const allVoices = voicesFor(provider);
  const voices = allVoices.filter((v) => v.gender === gender);
  // Engines that have an API key on the server. Unconfigured ones are hidden.
  const engines = (Object.keys(PROVIDERS) as Provider[]).filter((p) => !config || config.providers[p]);

  // Keep the selected voice valid when the engine or voice list changes.
  useEffect(() => {
    if (!allVoices.some((v) => v.id === voice)) {
      setVoice((allVoices.find((x) => x.gender === gender) ?? allVoices[0])?.id ?? "");
    }
  }, [allVoices, voice, gender]);

  function playPreview(v: Voice) {
    if (!v.preview) return;
    previewEl.current?.pause();
    if (previewing === v.id) {
      setPreviewing("");
      return;
    }
    const a = new Audio(v.preview);
    previewEl.current = a;
    setPreviewing(v.id);
    a.onended = () => setPreviewing("");
    a.play().catch(() => setPreviewing(""));
  }
  const lang = resolveLang(langMode, text);
  const mix = scriptMix(text);
  const plan = useMemo(() => planScript(text, rhythm, PROVIDERS[provider].maxChunk), [text, rhythm, provider]);
  const est = estimateSeconds(plan, pace);
  const tooLong = text.length > MAX_SCRIPT;
  const busy = status === "voicing" || status === "mastering";
  const totalChars = plan.reduce((n, seg) => n + seg.text.length, 0);
  const userLeft = usage && !usage.owner && usage.userLimit ? Math.max(0, usage.userLimit - usage.userUsed) : Infinity;
  const siteLeft = usage && !usage.owner && usage.siteLimit ? Math.max(0, usage.siteLimit - usage.siteUsed) : Infinity;
  const quotaMsg =
    totalChars > userLeft
      ? userLeft === 0
        ? "You've used today's free limit. It resets at midnight."
        : `This script needs ${totalChars.toLocaleString("en-IN")} characters, but you have ${userLeft.toLocaleString("en-IN")} left today. Shorten it or come back tomorrow.`
      : totalChars > siteLeft
        ? "Today's free quota for this engine is almost used up. Try a shorter script, the other engine, or come back tomorrow."
        : "";

  function pickProvider(p: Provider) {
    setProvider(p);
    const list = voicesFor(p);
    setVoice((list.find((x) => x.gender === gender) ?? list[0]).id);
  }

  function pickGender(g: Gender) {
    setGender(g);
    setVoice((allVoices.find((x) => x.gender === g) ?? allVoices[0]).id);
  }

  function insertPause() {
    const el = area.current;
    if (!el) return;
    const { selectionStart: s, selectionEnd: e } = el;
    const tag = " [pause] ";
    const next = text.slice(0, s) + tag + text.slice(e);
    setText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + tag.length, s + tag.length);
    });
  }

  const generate = useCallback(async () => {
    if (!plan.length || busy || tooLong || quotaMsg) return;
    setStatus("voicing");
    setError("");
    setProgress(0);
    bus.generating = true;
    abort.current = new AbortController();
    try {
      try {
        sessionStorage.setItem("narrato:code", accessCode);
      } catch {}

      // 1) Voice every segment (sequential = steady progress, gentle on rate limits)
      const parts: Part[] = [];
      for (let i = 0; i < plan.length; i++) {
        const res = await fetch("/api/tts", {
          method: "POST",
          signal: abort.current.signal,
          headers: { "Content-Type": "application/json", "x-access-code": accessCode },
          body: JSON.stringify({ text: plan[i].text, provider, voice, lang, pace, delivery }),
        });
        if (!res.ok) {
          const j = await res.json().catch(() => ({}));
          throw new Error(j.error || `Request failed (${res.status})`);
        }
        const pcm = trimSilence(await decodeToPcm(await res.arrayBuffer()));
        parts.push({ pcm, pauseAfter: plan[i].pauseAfter });
        const p = ((i + 1) / plan.length) * 0.85;
        setProgress(p);
        bus.progress = p;
      }

      // 2) Master: exact pauses, smooth joins, even loudness, then encode
      setStatus("mastering");
      const pcm = master(parts);
      const blob = format === "wav" ? encodeWav(pcm) : await encodeMp3(pcm, (x) => setProgress(0.85 + x * 0.15));
      setProgress(1);

      const url = URL.createObjectURL(blob);
      const v = allVoices.find((x) => x.id === voice) ?? allVoices[0];
      const stamp = new Date();
      const name = `narrato-${v.name.split(" ")[0].toLowerCase()}-${stamp.getHours()}${String(stamp.getMinutes()).padStart(2, "0")}.${format}`;
      const take: Take = { id: stamp.getTime(), provider, url, name, voice: v.name, format };
      setTakes((t) => [take, ...t].slice(0, 6));
      setActive(take);
      setStatus("done");
      refreshUsage(provider, accessCode);
    } catch (e) {
      if ((e as Error).name === "AbortError") setStatus("idle");
      else {
        setError((e as Error).message || "Something went wrong.");
        setStatus("error");
        refreshUsage(provider, accessCode);
      }
    } finally {
      bus.generating = false;
    }
  }, [plan, busy, tooLong, quotaMsg, accessCode, provider, voice, lang, pace, delivery, format, refreshUsage, allVoices]);

  // Ctrl/Cmd + Enter to generate
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") generate();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [generate]);

  const noKey = config && !config.providers[provider];

  return (
    <section className="studio glass" id="studio" aria-label="Voice studio">
      <div className="studio-grid">
        {/* ── Script ── */}
        <div className="script">
          <div className="row between">
            <label htmlFor="script" className="label">Your script</label>
            <div className="chips" role="group" aria-label="Sample scripts">
              {SAMPLES.map((s) => (
                <button key={s.label} className="chip" onClick={() => setText(s.text)}>{s.label}</button>
              ))}
            </div>
          </div>
          <textarea
            id="script"
            ref={area}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Paste your script here — Hindi, English or Hinglish…"
            spellCheck={false}
          />
          <div className="row between">
            <div className="meta">
              <span className={tooLong ? "over" : ""}><b>{text.trim().length.toLocaleString()}</b> / {MAX_SCRIPT.toLocaleString()}</span>
              <span>Detected <b>{mix}</b></span>
              <span>≈ <b>{formatTime(est)}</b> audio</span>
            </div>
            <button className="chip" onClick={insertPause} title="Insert a dramatic pause at the cursor">+ Pause</button>
          </div>
          <details className="tips">
            <summary>How to make it sound natural</summary>
            <ul>
              <li><b>Comma ( , )</b> → a short breath. <b>Full stop / ।</b> → sentence ending with falling tone.</li>
              <li><b>Blank line</b> → paragraph break with a longer pause.</li>
              <li><b>[pause]</b> → dramatic pause. Exact length: <b>[pause 2s]</b> or <b>[pause 500ms]</b>.</li>
              <li><b>...</b> and <b>—</b> → hesitation or a thoughtful beat. <b>?</b> and <b>!</b> change the intonation.</li>
              <li>Hinglish: write Hindi words in Devanagari and English words in English (आपका order confirm हो गया).</li>
            </ul>
          </details>
        </div>

        {/* ── Controls ── */}
        <div className="controls">
          {config && engines.length > 1 && (
            <div className="field">
              <span className="label">Engine</span>
              <div className="seg">
                {engines.map((p) => (
                  <button key={p} aria-pressed={provider === p} onClick={() => pickProvider(p)}>
                    {PROVIDERS[p].label}
                  </button>
                ))}
              </div>
              <small>{PROVIDERS[provider].blurb}</small>
            </div>
          )}
          {config && engines.length === 0 && (
            <p className="error">No voice engine is set up yet. Add ELEVENLABS_API_KEY (or SARVAM_API_KEY) in Vercel settings and redeploy.</p>
          )}

          <div className="field">
            <span className="label">Voice</span>
            <div className="seg small">
              {(["female", "male"] as Gender[]).map((g) => (
                <button key={g} aria-pressed={gender === g} onClick={() => pickGender(g)}>
                  {g === "female" ? "Female" : "Male"}
                </button>
              ))}
            </div>
            <div className={`voices${voices.length > 6 ? " many" : ""}`}>
              {voices.map((v) => (
                <div key={v.id} className="voice-wrap">
                  <button className="voice" aria-pressed={voice === v.id} onClick={() => setVoice(v.id)}>
                    <span className="avatar" aria-hidden>{v.name[0]}</span>
                    <span>
                      <b>{v.name}</b>
                      <small>{v.tone}</small>
                    </span>
                  </button>
                  {v.preview && (
                    <button className="pv" onClick={() => playPreview(v)} aria-label={previewing === v.id ? `Stop ${v.name} sample` : `Play ${v.name} sample`}>
                      {previewing === v.id ? (
                        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><rect x="6" y="6" width="12" height="12" rx="2" /></svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
                      )}
                    </button>
                  )}
                </div>
              ))}
              {!voices.length && <small>No {gender} voices in this account yet.</small>}
            </div>
          </div>

          <div className="field">
            <span className="label">Delivery</span>
            <div className="seg small">
              {(Object.keys(DELIVERY) as Delivery[]).map((d) => (
                <button key={d} aria-pressed={delivery === d} onClick={() => setDelivery(d)}>{DELIVERY[d].label}</button>
              ))}
            </div>
            <small>{DELIVERY[delivery].hint}</small>
          </div>

          <div className="field">
            <span className="label">Pauses</span>
            <div className="seg small">
              {(Object.keys(RHYTHMS) as Rhythm[]).map((r) => (
                <button key={r} aria-pressed={rhythm === r} onClick={() => setRhythm(r)}>{RHYTHMS[r].label}</button>
              ))}
            </div>
          </div>

          <div className="field">
            <label className="label row between" htmlFor="pace">
              <span>Speed</span>
              <output>{pace.toFixed(2)}×</output>
            </label>
            <input id="pace" type="range" min={0.6} max={1.6} step={0.05} value={pace} onChange={(e) => setPace(Number(e.target.value))} style={{ ["--p" as string]: `${((pace - 0.6) / 1.0) * 100}%` }} />
          </div>

          <div className={provider === "sarvam" ? "two" : ""}>
            {provider === "sarvam" && (
            <div className="field">
              <label className="label" htmlFor="lang">Language</label>
              <select id="lang" value={langMode} onChange={(e) => setLangMode(e.target.value as LangMode)}>
                <option value="auto">Auto ({lang === "hi-IN" ? "Hindi" : "English"})</option>
                <option value="hi-IN">Hindi / Hinglish</option>
                <option value="en-IN">English (Indian)</option>
              </select>
            </div>
            )}
            <div className="field">
              <label className="label" htmlFor="fmt">Download as</label>
              <select id="fmt" value={format} onChange={(e) => setFormat(e.target.value as AudioFormat)}>
                <option value="mp3">MP3 · 192 kbps</option>
                <option value="wav">WAV · 48 kHz lossless</option>
              </select>
            </div>
          </div>

          {(config?.accessCodeRequired || showCode) && (
            <div className="field">
              <label className="label" htmlFor="code">{config?.accessCodeRequired ? "Access code" : "Owner code"}</label>
              <input id="code" type="password" value={accessCode} onChange={(e) => setAccessCode(e.target.value)} placeholder="Ask the site owner" autoComplete="off" />
            </div>
          )}

          {busy ? (
            <button className="primary" onClick={() => abort.current?.abort()} disabled={status === "mastering"}>
              <span className="bar" style={{ width: `${Math.round(progress * 100)}%` }} />
              <span className="lbl">
                {status === "voicing" ? `Voicing ${Math.round(progress * 100)}% · Cancel` : "Mastering audio…"}
              </span>
            </button>
          ) : (
            <button className="primary" onClick={generate} disabled={!plan.length || Boolean(noKey) || tooLong || Boolean(quotaMsg)}>
              <span className="lbl">Generate voice</span>
              <kbd>Ctrl ↵</kbd>
            </button>
          )}
          {usage && (
            <div className="quota">
              {usage.owner ? (
                <span>Owner mode · no daily limit</span>
              ) : usage.userLimit ? (
                <>
                  <div className="row between">
                    <span>Free today: <b>{userLeft.toLocaleString("en-IN")}</b> / {usage.userLimit.toLocaleString("en-IN")} characters</span>
                    <span>this script: <b>{totalChars.toLocaleString("en-IN")}</b></span>
                  </div>
                  <div className="meter" aria-hidden>
                    <i style={{ width: `${Math.min(100, (usage.userUsed / usage.userLimit) * 100)}%` }} />
                    <i className="next" style={{ left: `${Math.min(100, (usage.userUsed / usage.userLimit) * 100)}%`, width: `${Math.min(100 - Math.min(100, (usage.userUsed / usage.userLimit) * 100), (totalChars / usage.userLimit) * 100)}%` }} />
                  </div>
                  <small>Resets at midnight · ≈ {formatTime(userLeft / 14)} of audio left</small>
                </>
              ) : (
                <span>No daily limit on this site</span>
              )}
              {config?.ownerCodeEnabled && !config.accessCodeRequired && !showCode && !usage.owner && (
                <button className="link" onClick={() => setShowCode(true)}>Owner? Enter code</button>
              )}
            </div>
          )}
          {quotaMsg && !busy && <p className="error">{quotaMsg}</p>}
          {tooLong && <p className="error">Script is too long. Keep it under {MAX_SCRIPT.toLocaleString()} characters, or split it into two parts.</p>}
          {noKey && <p className="error">No API key for {PROVIDERS[provider].label} on the server. Add it in .env.local or Vercel settings.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
      </div>

      {active && (
        <div className="output">
          <Player key={active.id} src={active.url} name={active.name} title={`${active.voice} · ${active.format.toUpperCase()}`} />
          {active.provider === "elevenlabs" && <small className="credit">Voice generated with ElevenLabs. On the free plan, credit "elevenlabs.io" when you share it.</small>}
          {takes.length > 1 && (
            <div className="takes">
              <span className="label">This session</span>
              {takes.map((t) => (
                <button key={t.id} className="chip" aria-pressed={active.id === t.id} onClick={() => setActive(t)}>
                  {t.voice} · {t.format}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
