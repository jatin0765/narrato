// Daily usage limits, so free API credits last.
//
//  • Per visitor: DAILY_CHARS_PER_USER characters per day (by IP), across engines.
//  • Per engine:  SARVAM_DAILY_CHARS / ELEVENLABS_DAILY_CHARS for the whole site per day.
//  • 0 means "no limit". Counters reset at midnight in LIMIT_TIMEZONE (default India).
//
// Storage: Upstash Redis (free tier, works on Vercel) when UPSTASH_* env vars are set.
// Without it, counters live in server memory: fine for local testing, but on Vercel each
// instance has its own memory and restarts reset it, so limits become approximate.
import "server-only";
import type { Provider } from "./voices";

const mem = new Map<string, number>();

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : d;
};

export function limitsFor(provider: Provider) {
  return {
    perUser: num(process.env.DAILY_CHARS_PER_USER, 1500),
    total: provider === "sarvam" ? num(process.env.SARVAM_DAILY_CHARS, 3000) : num(process.env.ELEVENLABS_DAILY_CHARS, 300),
  };
}

export const sharedStore = () => Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

function today() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: process.env.LIMIT_TIMEZONE || "Asia/Kolkata" }).format(new Date());
}

async function redis(cmds: (string | number)[][]): Promise<unknown[] | null> {
  if (!sharedStore()) return null;
  const res = await fetch(`${process.env.UPSTASH_REDIS_REST_URL}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmds.map((c) => c.map(String))),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Usage store error (${res.status})`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  return out.map((r) => {
    if (r.error) throw new Error(`Usage store: ${r.error}`);
    return r.result;
  });
}

const key = (k: string) => `narrato:${today()}:${k}`;

async function add(k: string, n: number): Promise<number> {
  const full = key(k);
  const r = await redis([["INCRBY", full, n], ["EXPIRE", full, 172800]]);
  if (r) return Number(r[0]);
  const v = (mem.get(full) || 0) + n;
  mem.set(full, v);
  if (mem.size > 20000) mem.clear(); // bounded memory
  return v;
}

async function read(keys: string[]): Promise<number[]> {
  const full = keys.map(key);
  const r = await redis([["MGET", ...full]]);
  if (r) return (r[0] as (string | null)[]).map((x) => Number(x) || 0);
  return full.map((k) => mem.get(k) || 0);
}

export type ReserveResult = { ok: true } | { ok: false; reason: "user" | "site"; message: string };

/** Count characters before calling the engine. Refund them if the call fails. */
export async function reserve(visitor: string, provider: Provider, chars: number): Promise<ReserveResult> {
  const L = limitsFor(provider);
  const u = await add(`u:${visitor}`, chars);
  if (L.perUser && u > L.perUser) {
    await add(`u:${visitor}`, -chars);
    return { ok: false, reason: "user", message: `Daily limit reached: ${L.perUser.toLocaleString("en-IN")} characters per day. Come back tomorrow!` };
  }
  const t = await add(`t:${provider}`, chars);
  if (L.total && t > L.total) {
    await add(`u:${visitor}`, -chars);
    await add(`t:${provider}`, -chars);
    return { ok: false, reason: "site", message: "Today's free quota for this voice engine is used up. Try the other engine or come back tomorrow." };
  }
  return { ok: true };
}

export async function refund(visitor: string, provider: Provider, chars: number) {
  await add(`u:${visitor}`, -chars);
  await add(`t:${provider}`, -chars);
}

export async function usageFor(visitor: string, provider: Provider) {
  const L = limitsFor(provider);
  const [userUsed, siteUsed] = await read([`u:${visitor}`, `t:${provider}`]);
  return { userUsed, userLimit: L.perUser, siteUsed, siteLimit: L.total };
}

/** Best-effort visitor id: the client's IP as reported by the host. */
export function visitorId(h: Headers): string {
  return h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

/** Owner code skips limits (for the site owner's own use). */
export function isOwner(h: Headers): boolean {
  const owner = process.env.OWNER_CODE;
  return Boolean(owner) && h.get("x-access-code") === owner;
}
