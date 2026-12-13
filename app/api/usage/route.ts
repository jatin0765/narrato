import { NextRequest, NextResponse } from "next/server";
import { isOwner, usageFor, visitorId } from "@/lib/usage";
import { PROVIDERS, type Provider } from "@/lib/voices";

export const dynamic = "force-dynamic";

// How much of today's quota this visitor (and the site) has left.
export async function GET(req: NextRequest) {
  const provider = (req.nextUrl.searchParams.get("provider") || "sarvam") as Provider;
  if (!(provider in PROVIDERS)) return NextResponse.json({ error: "Unknown provider." }, { status: 400 });
  if (isOwner(req.headers)) return NextResponse.json({ owner: true, userUsed: 0, userLimit: 0, siteUsed: 0, siteLimit: 0 });
  try {
    return NextResponse.json({ owner: false, ...(await usageFor(visitorId(req.headers), provider)) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
