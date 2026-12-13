import { NextResponse } from "next/server";
import { configuredProviders } from "@/lib/providers";
import { sharedStore } from "@/lib/usage";

export const dynamic = "force-dynamic";

// Tells the UI which engines have keys and which codes exist. Never returns secrets.
export function GET() {
  return NextResponse.json({
    providers: configuredProviders(),
    accessCodeRequired: Boolean(process.env.ACCESS_CODE),
    ownerCodeEnabled: Boolean(process.env.OWNER_CODE),
    limitsShared: sharedStore(),
  });
}
