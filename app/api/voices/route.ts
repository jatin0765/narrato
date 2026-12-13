import { NextResponse } from "next/server";
import { elevenVoices } from "@/lib/providers";
import { VOICES } from "@/lib/voices";

export const dynamic = "force-dynamic";

// Voices from the ElevenLabs account behind ELEVENLABS_API_KEY.
// Falls back to the two env-var slots if the list can't be loaded.
export async function GET() {
  if (!process.env.ELEVENLABS_API_KEY) return NextResponse.json({ voices: [], source: "none" });
  try {
    const voices = await elevenVoices();
    if (voices.length) return NextResponse.json({ voices, source: "account" });
  } catch (e) {
    console.error("[voices]", (e as Error).message);
  }
  return NextResponse.json({ voices: VOICES.elevenlabs, source: "fallback" });
}
