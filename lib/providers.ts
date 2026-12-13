// Server-only: talks to the TTS providers. API keys never leave the server.
import "server-only";
import type { Delivery, Provider, Voice } from "./voices";
import type { Lang } from "./text";

export interface SynthRequest {
  text: string;
  voice: string;
  lang: Lang;
  pace: number; // 0.5..2 (UI range), clamped per provider
  delivery: Delivery;
}

export interface SynthResult {
  audio: Buffer;
  mime: string;
}

export class ProviderError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export function configuredProviders(): Record<Provider, boolean> {
  return {
    sarvam: Boolean(process.env.SARVAM_API_KEY),
    elevenlabs: Boolean(process.env.ELEVENLABS_API_KEY),
  };
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

async function readError(res: Response): Promise<string> {
  try {
    const j = await res.json();
    const m = j?.error?.message || j?.detail?.message || j?.detail;
    return typeof m === "string" ? m : JSON.stringify(j).slice(0, 200);
  } catch {
    return res.statusText;
  }
}

// Sarvam "temperature": low = steady, high = more expressive (too high can add artifacts).
const SARVAM_TEMPERATURE: Record<Delivery, number> = { calm: 0.35, natural: 0.6, expressive: 0.85 };

// Docs: https://docs.sarvam.ai/api-reference-docs/text-to-speech/convert
async function sarvam(req: SynthRequest): Promise<SynthResult> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) throw new ProviderError("Sarvam API key is not configured on the server.", 500);

  const res = await fetch("https://api.sarvam.ai/text-to-speech", {
    method: "POST",
    headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text: req.text,
      language_code: req.lang,
      model: process.env.SARVAM_MODEL || "bulbul:v3",
      speaker: req.voice,
      pace: clamp(req.pace, 0.5, 2),
      temperature: SARVAM_TEMPERATURE[req.delivery],
      // Lossless 48 kHz parts; the browser masters and encodes the final file.
      speech_sample_rate: 48000,
      output_audio_codec: "wav",
      enable_preprocessing: true, // reads numbers, dates and English words naturally
    }),
  });
  if (!res.ok) throw new ProviderError(`Sarvam: ${await readError(res)}`, res.status === 429 ? 429 : 502);

  const json = (await res.json()) as { audios?: string[] };
  if (!json.audios?.length) throw new ProviderError("Sarvam returned no audio.");
  if (json.audios.length > 1) {
    // Multiple WAVs can't be byte-joined; the browser decodes only one file per request.
    throw new ProviderError("Sarvam returned several audio files for one part. Try a shorter script part.");
  }
  return { audio: Buffer.from(json.audios[0], "base64"), mime: "audio/wav" };
}

// ElevenLabs: lower stability = more emotional range; "style" exaggerates the voice's character.
const ELEVEN_SETTINGS: Record<Delivery, { stability: number; style: number }> = {
  calm: { stability: 0.7, style: 0 },
  natural: { stability: 0.45, style: 0.2 },
  expressive: { stability: 0.28, style: 0.45 },
};

// Docs: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
async function elevenlabs(req: SynthRequest): Promise<SynthResult> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) throw new ProviderError("ElevenLabs API key is not configured on the server.", 500);

  // Account voices arrive as real ids; "el-male"/"el-female" are env-var fallback slots.
  const voiceId =
    req.voice === "el-female"
      ? process.env.ELEVENLABS_FEMALE_VOICE_ID || "EXAVITQu4vr4xnVDxDoL"
      : req.voice === "el-male"
        ? process.env.ELEVENLABS_MALE_VOICE_ID || "JBFqnCBsd6RMkjVDRZzb"
        : req.voice;
  const format = process.env.ELEVENLABS_OUTPUT_FORMAT || "mp3_44100_128";
  const s = ELEVEN_SETTINGS[req.delivery];

  const res = await fetch(
    `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(voiceId)}?output_format=${encodeURIComponent(format)}`,
    {
      method: "POST",
      headers: { "xi-api-key": key, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({
        text: req.text,
        model_id: process.env.ELEVENLABS_MODEL || "eleven_multilingual_v2",
        voice_settings: {
          stability: s.stability,
          similarity_boost: 0.8,
          style: s.style,
          use_speaker_boost: true,
          speed: clamp(req.pace, 0.7, 1.2), // ElevenLabs accepts a narrower range
        },
      }),
    },
  );
  if (!res.ok) throw new ProviderError(`ElevenLabs: ${await readError(res)}`, res.status === 429 ? 429 : 502);
  return { audio: Buffer.from(await res.arrayBuffer()), mime: "audio/mpeg" };
}

// ── ElevenLabs account voices ────────────────────────────────────
// Loads the voices that actually exist in the key owner's account, so ids are
// always valid. Needs the API key's "Voices: Read" permission. Cached 10 minutes.
let voiceCache: { at: number; voices: Voice[] } | null = null;

export async function elevenVoices(): Promise<Voice[]> {
  const key = process.env.ELEVENLABS_API_KEY;
  if (!key) return [];
  if (voiceCache && Date.now() - voiceCache.at < 10 * 60_000) return voiceCache.voices;

  const res = await fetch("https://api.elevenlabs.io/v2/voices?page_size=100", {
    headers: { "xi-api-key": key },
    cache: "no-store",
  });
  if (!res.ok) throw new ProviderError(`ElevenLabs voices: ${await readError(res)}`, res.status === 401 ? 401 : 502);

  const json = (await res.json()) as {
    voices?: { voice_id: string; name: string; category?: string; labels?: Record<string, string>; preview_url?: string | null }[];
  };
  const voices: Voice[] = (json.voices ?? []).map((v) => {
    // Names look like "Bella - Professional, Bright, Warm"
    const [first, ...rest] = v.name.split(" - ");
    const tone = rest.join(" - ") || v.labels?.description || v.labels?.use_case || v.category || "";
    return {
      id: v.voice_id,
      name: first.trim(),
      gender: v.labels?.gender?.toLowerCase() === "male" ? "male" : "female",
      tone: tone.trim().slice(0, 42),
      preview: v.preview_url || undefined,
    };
  });
  voiceCache = { at: Date.now(), voices };
  return voices;
}

export async function synthesize(provider: Provider, req: SynthRequest): Promise<SynthResult> {
  return provider === "sarvam" ? sarvam(req) : elevenlabs(req);
}
