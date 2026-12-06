/**
 * Small in-memory sliding-window limiter for the endpoints that spend money (AI calls,
 * ElevenLabs, storage). Counters live in the memory of one server instance, so this is a
 * brake on abuse and runaway loops, not a hard global quota.
 */
const hits = new Map<string, number[]>();
let lastSweep = 0;

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterSeconds: number } {
  if (now - lastSweep > 60_000) {
    lastSweep = now;
    for (const [name, times] of hits) {
      if (!times.length || now - times[times.length - 1]! > 3_600_000) hits.delete(name);
    }
  }
  const recent = (hits.get(key) ?? []).filter((time) => now - time < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSeconds: Math.max(1, Math.ceil((recent[0]! + windowMs - now) / 1000)) };
  }
  recent.push(now);
  hits.set(key, recent);
  return { ok: true, retryAfterSeconds: 0 };
}

export function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("cf-connecting-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0] ?? request.headers.get("x-real-ip");
  return forwarded?.trim() || null;
}

const HOUR = 3_600_000;

/** Returns a 429 response when this library or network address has used up its hourly budget. */
export function limitRequest(
  request: Request,
  deviceId: string,
  scope: "ai" | "align" | "upload",
): Response | null {
  const budgets = { ai: [60, 150], align: [30, 60], upload: [20, 40] } as const;
  const [perDevice, perIp] = budgets[scope];
  const ip = clientIp(request);
  const checks = [rateLimit(`${scope}:device:${deviceId}`, perDevice, HOUR), ...(ip ? [rateLimit(`${scope}:ip:${ip}`, perIp, HOUR)] : [])];
  const blocked = checks.find((check) => !check.ok);
  if (!blocked) return null;
  return new Response(JSON.stringify({ error: "Too many requests. Please try again later." }), {
    status: 429,
    headers: { "Content-Type": "application/json", "Retry-After": String(blocked.retryAfterSeconds) },
  });
}
