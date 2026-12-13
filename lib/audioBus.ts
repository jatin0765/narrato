// Tiny shared store between the audio player and the 3D scene.
// The scene reads frequency levels every frame; no React re-renders involved.

let ctx: AudioContext | null = null;
let analyser: AnalyserNode | null = null;
let bins: Uint8Array<ArrayBuffer> | null = null;
const sources = new WeakMap<HTMLMediaElement, MediaElementAudioSourceNode>();

export const bus = {
  generating: false,
  progress: 0, // 0..1 while generating
};

/** Route an <audio> element through an analyser. Call from a user gesture (e.g. play click). */
export function attachAudio(el: HTMLMediaElement) {
  try {
    if (!ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.82;
      bins = new Uint8Array(analyser.frequencyBinCount);
      analyser.connect(ctx.destination);
    }
    if (!sources.has(el) && analyser) {
      const src = ctx.createMediaElementSource(el);
      src.connect(analyser);
      sources.set(el, src);
    }
    if (ctx.state === "suspended") void ctx.resume();
  } catch {
    // Visuals are optional; playback still works without the analyser.
  }
}

/** Returns bass / mid / treble / overall levels in 0..1. */
export function readLevels() {
  if (!analyser || !bins) return { bass: 0, mid: 0, treble: 0, level: 0 };
  analyser.getByteFrequencyData(bins);
  const n = bins.length;
  const avg = (a: number, b: number) => {
    let s = 0;
    for (let i = a; i < b; i++) s += bins![i];
    return s / ((b - a) * 255);
  };
  const bass = avg(0, Math.floor(n * 0.08));
  const mid = avg(Math.floor(n * 0.08), Math.floor(n * 0.4));
  const treble = avg(Math.floor(n * 0.4), n);
  return { bass, mid, treble, level: bass * 0.5 + mid * 0.35 + treble * 0.15 };
}
