// Voice catalog shared by the UI and the API (the API re-validates every id).
// Sarvam ids are bulbul:v3 speaker names (lowercase, case-sensitive).
// Listen to all of them at https://dashboard.sarvam.ai before finalising.

export type Provider = "sarvam" | "elevenlabs";
export type Gender = "male" | "female";
export type AudioFormat = "mp3" | "wav";
export type Delivery = "calm" | "natural" | "expressive";

export interface Voice {
  id: string;
  name: string;
  gender: Gender;
  tone: string;
  preview?: string; // short sample clip URL (ElevenLabs account voices)
}

export const PROVIDERS: Record<Provider, { label: string; blurb: string; maxChunk: number }> = {
  sarvam: {
    label: "Sarvam Bulbul",
    blurb: "Built for Indian languages. Best for Hindi and Hinglish.",
    maxChunk: 1500, // API limit is 2500 characters
  },
  elevenlabs: {
    label: "ElevenLabs",
    blurb: "Very expressive. Best for English, good for Hindi.",
    maxChunk: 2500,
  },
};

export const DELIVERY: Record<Delivery, { label: string; hint: string }> = {
  calm: { label: "Calm", hint: "Steady and even, like a documentary or e-learning." },
  natural: { label: "Natural", hint: "Everyday storytelling with natural rise and fall." },
  expressive: { label: "Expressive", hint: "More emotion and energy, like a YouTuber or ad." },
};

export const VOICES: Record<Provider, Voice[]> = {
  sarvam: [
    { id: "shubh", name: "Shubh", gender: "male", tone: "Warm, confident narrator" },
    { id: "aditya", name: "Aditya", gender: "male", tone: "Clear, professional" },
    { id: "rahul", name: "Rahul", gender: "male", tone: "Friendly, conversational" },
    { id: "kabir", name: "Kabir", gender: "male", tone: "Deep, cinematic" },
    { id: "ishita", name: "Ishita", gender: "female", tone: "Bright, natural" },
    { id: "priya", name: "Priya", gender: "female", tone: "Soft, storytelling" },
    { id: "neha", name: "Neha", gender: "female", tone: "Crisp, news-style" },
    { id: "kavya", name: "Kavya", gender: "female", tone: "Calm, explainer" },
  ],
  elevenlabs: [
    // Fallback only: the site normally loads your real ElevenLabs voices from
    // your account (/api/voices). These slots map to env-var voice ids.
    { id: "el-male", name: "Male (ElevenLabs)", gender: "male", tone: "Expressive, studio" },
    { id: "el-female", name: "Female (ElevenLabs)", gender: "female", tone: "Expressive, studio" },
  ],
};

export function isValidVoice(provider: Provider, id: string): boolean {
  return VOICES[provider]?.some((v) => v.id === id) ?? false;
}
