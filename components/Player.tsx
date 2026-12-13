"use client";

import { useEffect, useRef, useState } from "react";
import { attachAudio } from "@/lib/audioBus";
import { formatTime } from "@/lib/text";

export default function Player({ src, name, title }: { src: string; name: string; title: string }) {
  const el = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [t, setT] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    const a = el.current!;
    const onTime = () => setT(a.currentTime);
    const onMeta = () => setDur(a.duration);
    const onEnd = () => setPlaying(false);
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("durationchange", onMeta);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("durationchange", onMeta);
      a.removeEventListener("ended", onEnd);
    };
  }, []);

  async function toggle() {
    const a = el.current!;
    attachAudio(a); // must run inside a click for browsers' autoplay rules
    if (a.paused) {
      try {
        await a.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    } else {
      a.pause();
      setPlaying(false);
    }
  }

  return (
    <div className="player">
      <audio ref={el} src={src} preload="metadata" />
      <button className="play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
        {playing ? (
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
        ) : (
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
        )}
      </button>
      <div className="track">
        <div className="row between">
          <b>{title}</b>
          <span className="time">{formatTime(t)} / {formatTime(dur)}</span>
        </div>
        <input
          type="range"
          min={0}
          max={dur || 0}
          step={0.01}
          value={t}
          aria-label="Seek"
          onChange={(e) => {
            const v = Number(e.target.value);
            el.current!.currentTime = v;
            setT(v);
          }}
          style={{ ["--p" as string]: `${dur ? (t / dur) * 100 : 0}%` }}
        />
      </div>
      <a className="download" href={src} download={name}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden><path d="M12 3v12m0 0l-5-5m5 5l5-5M4 19h16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        Download
      </a>
    </div>
  );
}
