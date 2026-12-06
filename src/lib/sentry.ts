/**
 * Small, dependency-free error reporting to Sentry (project "Asvari").
 *
 * The full Sentry SDK for TanStack Start needs a newer @tanstack/react-start than this app
 * uses, so errors are sent straight to Sentry's envelope endpoint instead. The DSN below is a
 * public client key: it can only submit events, never read them.
 *
 * Privacy: only the error message, a stack trace and the page path go out. UUIDs (library
 * ids, song ids) are replaced with "<id>", and query strings, cookies and headers are never sent.
 */
const SENTRY_KEY = "ab836b0046998436ceddbd62bdde9394";
const SENTRY_HOST = "o4512555177672704.ingest.us.sentry.io";
const SENTRY_PROJECT = "4512555191173120";
const ENDPOINT = `https://${SENTRY_HOST}/api/${SENTRY_PROJECT}/envelope/?sentry_version=7&sentry_client=asvari-lite%2F1.0&sentry_key=${SENTRY_KEY}`;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;
const MAX_FRAMES = 50;
const MAX_PER_FINGERPRINT = 3;
const MAX_TOTAL = 30;

export type ErrorContext = Record<string, string | number | boolean | undefined>;

export function scrub(text: string, limit = 1000): string {
  return text.replace(UUID, "<id>").slice(0, limit);
}

/** Errors that are expected control flow or not worth a report. */
export function shouldIgnore(error: unknown): boolean {
  if (error instanceof Response) return error.status < 500;
  if (error && typeof error === "object") {
    const candidate = error as { statusCode?: unknown; status?: unknown; isRedirect?: unknown; isNotFound?: unknown; name?: unknown; message?: unknown };
    if (candidate.isRedirect || candidate.isNotFound) return true;
    const status = typeof candidate.statusCode === "number" ? candidate.statusCode : typeof candidate.status === "number" ? candidate.status : undefined;
    if (status !== undefined && status < 500) return true;
    if (candidate.name === "AbortError") return true;
    if (typeof candidate.message === "string" && /ResizeObserver loop/i.test(candidate.message)) return true;
  }
  return false;
}

interface Frame {
  function?: string;
  filename: string;
  lineno?: number;
  colno?: number;
}

/** Turns a V8/Firefox-style stack string into Sentry frames (oldest call first). */
export function parseStack(stack: string | undefined): Frame[] {
  if (!stack) return [];
  const frames: Frame[] = [];
  for (const line of stack.split("\n").slice(0, MAX_FRAMES + 1)) {
    const v8 = /^\s*at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?\s*$/.exec(line);
    const gecko = v8 ? null : /^(.*?)@(.+?):(\d+):(\d+)\s*$/.exec(line);
    const match = v8 ?? gecko;
    if (!match) continue;
    const frame: Frame = { filename: scrub(match[2]!, 300), lineno: Number(match[3]), colno: Number(match[4]) };
    if (match[1]) frame.function = scrub(match[1], 200);
    frames.push(frame);
  }
  return frames.slice(0, MAX_FRAMES).reverse();
}

function describe(error: unknown): { type: string; value: string; stack?: string } {
  if (error instanceof Error) return { type: error.name || "Error", value: error.message, ...(error.stack ? { stack: error.stack } : {}) };
  if (error instanceof Response) return { type: "ResponseError", value: `Response ${error.status}${error.url ? ` at ${error.url}` : ""}` };
  if (typeof error === "string") return { type: "Error", value: error };
  try {
    return { type: "Error", value: JSON.stringify(error) ?? String(error) };
  } catch {
    return { type: "Error", value: String(error) };
  }
}

const hex = (length: number) => Array.from({ length }, () => Math.floor(Math.random() * 16).toString(16)).join("");

function pageUrl(): string | undefined {
  if (typeof window === "undefined") return undefined;
  return scrub(`${window.location.origin}${window.location.pathname}`, 300);
}

function environment(): string {
  if (typeof window === "undefined") return process.env["NODE_ENV"] === "production" ? "production" : "development";
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") return "development";
  return host.startsWith("id-preview--") || host.startsWith("preview--") ? "preview" : "production";
}

export function buildEvent(error: unknown, context: ErrorContext, now = Date.now()) {
  const { type, value, stack } = describe(error);
  const frames = parseStack(stack);
  const runtime = typeof window === "undefined" ? "server" : "browser";
  const url = pageUrl();
  return {
    event_id: hex(32),
    timestamp: now / 1000,
    platform: "javascript",
    level: "error",
    environment: environment(),
    tags: { runtime, ...Object.fromEntries(Object.entries(context).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])) },
    exception: {
      values: [{ type: scrub(type, 200), value: scrub(value, 500), mechanism: { type: "generic", handled: Boolean(context["handled"]) }, ...(frames.length ? { stacktrace: { frames } } : {}) }],
    },
    ...(url ? { request: { url } } : {}),
  };
}

const seen = new Map<string, number>();
let total = 0;

/** Sends an error to Sentry. Never throws, and never waits longer than two seconds. */
export async function captureError(error: unknown, context: ErrorContext = {}): Promise<void> {
  try {
    if (shouldIgnore(error)) return;
    if (typeof window !== "undefined" && (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1")) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const event = buildEvent(error, context);
    const first = event.exception.values[0]!;
    const fingerprint = `${first.type}:${first.value}:${first.stacktrace?.frames.at(-1)?.filename ?? ""}`;
    const count = (seen.get(fingerprint) ?? 0) + 1;
    seen.set(fingerprint, count);
    if (count > MAX_PER_FINGERPRINT || total >= MAX_TOTAL) return;
    total++;
    const body = `${JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      // text/plain keeps this a "simple" cross-origin request, so browsers send no preflight.
      await fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "text/plain;charset=UTF-8" }, keepalive: true, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  } catch {
    /* reporting must never cause an error of its own */
  }
}

let installed = false;

/** Reports uncaught errors and unhandled promise rejections in the browser. Safe to call twice. */
export function installGlobalErrorHandlers(): void {
  if (typeof window === "undefined" || installed) return;
  installed = true;
  window.addEventListener("error", (event) => {
    void captureError(event.error ?? event.message, { mechanism: "onerror" });
  });
  window.addEventListener("unhandledrejection", (event) => {
    void captureError(event.reason, { mechanism: "unhandledrejection" });
  });
}
