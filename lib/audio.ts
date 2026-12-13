// Narrato's "mastering" step, entirely in the browser:
//  1. decode every voiced part (WAV from Sarvam, MP3 from ElevenLabs) to 48 kHz PCM
//  2. trim the random leading/trailing silence each request comes with
//  3. join parts with the exact planned pauses, with tiny fades so joins never click
//  4. gently normalise loudness
//  5. export as lossless WAV or 192 kbps MP3
import { Mp3Encoder } from "@breezystack/lamejs";

export const SAMPLE_RATE = 48000;

export async function decodeToPcm(buf: ArrayBuffer): Promise<Float32Array> {
  const Ctx = window.OfflineAudioContext || (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new Ctx(1, 1, SAMPLE_RATE); // decodeAudioData resamples to the context's rate
  const audio = await ctx.decodeAudioData(buf.slice(0));
  if (audio.numberOfChannels === 1) return audio.getChannelData(0).slice();
  // Down-mix to mono: voiceovers are mono anyway.
  const out = new Float32Array(audio.length);
  for (let c = 0; c < audio.numberOfChannels; c++) {
    const ch = audio.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += ch[i] / audio.numberOfChannels;
  }
  return out;
}

/** Remove silence at both ends, keeping a short natural tail. */
export function trimSilence(pcm: Float32Array, threshold = 0.01, keepSec = 0.04): Float32Array {
  const win = Math.round(SAMPLE_RATE * 0.01); // 10 ms windows, so a single click doesn't count as speech
  const loud = (start: number) => {
    let peak = 0;
    for (let i = start; i < Math.min(start + win, pcm.length); i++) peak = Math.max(peak, Math.abs(pcm[i]));
    return peak > threshold;
  };
  let a = 0;
  while (a < pcm.length && !loud(a)) a += win;
  let b = pcm.length - win;
  while (b > a && !loud(b)) b -= win;
  if (a >= pcm.length) return new Float32Array(0);
  const keep = Math.round(SAMPLE_RATE * keepSec);
  return pcm.subarray(Math.max(0, a - keep), Math.min(pcm.length, b + win + keep));
}

export interface Part {
  pcm: Float32Array;
  pauseAfter: number; // seconds
}

/** Join parts with planned silences, fade every edge, and normalise to ~-1 dBFS peak. */
export function master(parts: Part[]): Int16Array {
  const fade = Math.round(SAMPLE_RATE * 0.006);
  const total = parts.reduce((n, p) => n + p.pcm.length + Math.round(p.pauseAfter * SAMPLE_RATE), 0);
  const mix = new Float32Array(total);
  let off = 0;
  let peak = 0;
  for (const p of parts) {
    const n = p.pcm.length;
    for (let i = 0; i < n; i++) {
      let g = 1;
      if (i < fade) g = i / fade;
      else if (i > n - fade) g = (n - i) / fade;
      const v = p.pcm[i] * g;
      mix[off + i] = v;
      if (Math.abs(v) > peak) peak = Math.abs(v);
    }
    off += n + Math.round(p.pauseAfter * SAMPLE_RATE);
  }
  // Normalise: bring the loudest moment to 0.89 (≈ -1 dBFS), never boost more than 2×.
  const gain = peak > 0 ? Math.min(2, 0.89 / peak) : 1;
  const out = new Int16Array(total);
  for (let i = 0; i < total; i++) {
    const s = Math.max(-1, Math.min(1, mix[i] * gain));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function encodeWav(pcm: Int16Array): Blob {
  const header = new ArrayBuffer(44);
  const v = new DataView(header);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  const bytes = pcm.length * 2;
  str(0, "RIFF");
  v.setUint32(4, 36 + bytes, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true); // PCM chunk size
  v.setUint16(20, 1, true); // PCM format
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, SAMPLE_RATE, true);
  v.setUint32(28, SAMPLE_RATE * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  str(36, "data");
  v.setUint32(40, bytes, true);
  return new Blob([header, pcm.buffer as ArrayBuffer], { type: "audio/wav" });
}

/** MP3 at 192 kbps. Yields to the browser regularly so the UI stays responsive. */
export async function encodeMp3(pcm: Int16Array, onProgress?: (p: number) => void, kbps = 192): Promise<Blob> {
  const enc = new Mp3Encoder(1, SAMPLE_RATE, kbps);
  const block = 1152;
  const chunks: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += block) {
    const out = enc.encodeBuffer(pcm.subarray(i, i + block));
    if (out.length) chunks.push(out.slice());
    if (i % (block * 400) === 0) {
      onProgress?.(i / pcm.length);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  const tail = enc.flush();
  if (tail.length) chunks.push(tail.slice());
  onProgress?.(1);
  return new Blob(chunks as BlobPart[], { type: "audio/mpeg" });
}
