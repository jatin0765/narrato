import "server-only";

// Best-effort, in-memory sliding window per IP. On serverless each instance has
// its own memory, so this slows abuse but is not a hard guarantee. For a hard
// limit use a shared store such as Upstash Redis (see README → Roadmap).
const hits = new Map<string, number[]>();

export function allow(ip: string, perMinute: number): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  if (recent.length >= perMinute) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear(); // keep memory bounded
  return true;
}
