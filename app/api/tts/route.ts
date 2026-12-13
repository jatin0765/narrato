import { NextRequest, NextResponse } from "next/server";
import { elevenVoices, synthesize, ProviderError } from "@/lib/providers";
import { allow } from "@/lib/rateLimit";
import { isOwner, refund, reserve, visitorId } from "@/lib/usage";
import { DELIVERY, isValidVoice, PROVIDERS, type Delivery, type Provider } from "@/lib/voices";
import type { Lang } from "@/lib/text";

export const runtime = "nodejs";
export const maxDuration = 60; // one part per request keeps this well under limits

const MAX_CHARS: Record<Provider, number> = { sarvam: 2500, elevenlabs: 3000 };

function bad(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(req: NextRequest) {
  const ip = visitorId(req.headers);
  const owner = isOwner(req.headers);
  if (!owner && !allow(ip, Number(process.env.RATE_LIMIT_PER_MIN) || 40)) {
    return bad("Too many requests. Wait a minute and try again.", 429);
  }

  const code = process.env.ACCESS_CODE;
  if (code && !owner && req.headers.get("x-access-code") !== code) {
    return bad("Access code is missing or wrong.", 401);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad("Request body must be JSON.");
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const provider = body.provider as Provider;
  const voice = String(body.voice ?? "");
  const lang = body.lang as Lang;
  const delivery = (body.delivery as Delivery) || "natural";
  const pace = Number(body.pace ?? 1);

  if (!(provider in PROVIDERS)) return bad("Unknown provider.");
  if (!text) return bad("Script is empty.");
  if (text.length > MAX_CHARS[provider]) return bad(`Each part must be under ${MAX_CHARS[provider]} characters.`);
  if (!isValidVoice(provider, voice)) {
    // ElevenLabs: accept real voice ids from the owner's account.
    if (provider !== "elevenlabs" || !/^[A-Za-z0-9]{8,40}$/.test(voice)) return bad("Unknown voice for this provider.");
    try {
      const list = await elevenVoices();
      if (list.length && !list.some((v) => v.id === voice)) return bad("This voice isn't in the ElevenLabs account.");
    } catch {
      // Voice list unavailable (e.g. key lacks Voices: Read). ElevenLabs itself will reject a bad id.
    }
  }
  if (lang !== "hi-IN" && lang !== "en-IN") return bad("Language must be hi-IN or en-IN.");
  if (!(delivery in DELIVERY)) return bad("Delivery must be calm, natural or expressive.");
  if (!Number.isFinite(pace) || pace < 0.5 || pace > 2) return bad("Pace must be between 0.5 and 2.");

  // Count characters against today's quota before spending API credits.
  if (!owner) {
    try {
      const r = await reserve(ip, provider, text.length);
      if (!r.ok) return NextResponse.json({ error: r.message, limit: r.reason }, { status: 429 });
    } catch (e) {
      console.error("[usage]", (e as Error).message);
      return bad("Usage limits are unavailable right now. Please try again shortly.", 503);
    }
  }

  try {
    const { audio, mime } = await synthesize(provider, { text, voice, lang, pace, delivery });
    return new NextResponse(new Uint8Array(audio), {
      headers: { "Content-Type": mime, "Cache-Control": "no-store" },
    });
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : 500;
    const msg = e instanceof Error ? e.message : "Unknown error";
    console.error("[tts]", provider, msg);
    if (!owner) await refund(ip, provider, text.length).catch(() => {});
    return bad(msg, status);
  }
}
