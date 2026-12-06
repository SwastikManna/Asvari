import type { LyricLine, SyncedLyrics } from "@/types/lyrics";

interface RawLine { text?: unknown; start?: unknown; end?: unknown }

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v));

/** Cleans raw AI output into well-formed synced lyrics. Returns null when there are no lines. */
export function normalizeLyrics(
  songId: string,
  body: { language?: unknown; lines?: unknown },
  duration: number,
): SyncedLyrics | null {
  const max = duration > 0 ? duration : Infinity;
  const lines: LyricLine[] = [];
  for (const raw of (Array.isArray(body.lines) ? body.lines : []) as RawLine[]) {
    const text = String(raw.text ?? "").trim();
    let start = num(raw.start);
    let end = num(raw.end);
    if (!text || !Number.isFinite(start)) continue;
    start = Math.max(0, Math.min(start, max));
    if (!Number.isFinite(end) || end <= start) end = start + 3;
    end = Math.min(end, max);
    if (end <= start) continue;
    const prev = lines[lines.length - 1];
    if (prev && start < prev.end) prev.end = Math.max(prev.start + 0.2, start);

    lines.push({
      id: `${songId}-line-${lines.length + 1}`,
      text,
      start,
      end,
    });
  }
  if (lines.length === 0) return null;
  return {
    language: typeof body.language === "string" && body.language ? body.language : "en",
    lines,
    wordTimingSource: "line-only",
  };
}

/** Asks the server to transcribe a saved song; the lyrics are stored with the song. */
export async function transcribeSavedSong(
  songId: string,
  deviceId: string,
  signal?: AbortSignal,
): Promise<SyncedLyrics> {
  const res = await fetch("/api/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: songId, deviceId }),
    signal: signal ?? null,
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string; lyrics?: SyncedLyrics };
  if (!res.ok || !body.lyrics) throw new Error(body.error ?? "Transcription failed.");
  return body.lyrics;
}

export interface WordAlignmentResult {
  lyrics: SyncedLyrics;
  aligned: boolean;
  reason?: WordAlignmentFailure;
}

/** Why a word-alignment request didn't produce word timings. */
export type WordAlignmentFailure =
  | "not_configured"
  | "auth_failed"
  | "quota_exceeded"
  | "rate_limited"
  | "service_error"
  | "no_match"
  | "file_too_large"
  | "audio_unavailable"
  | "unavailable";

/** A short message the player can show for each failure reason. */
export function alignmentFailureMessage(reason: WordAlignmentFailure | undefined): string {
  switch (reason) {
    case "not_configured":
      return "Word alignment isn't set up yet. Add ELEVENLABS_API_KEY to the app's server secrets.";
    case "auth_failed":
      return "The ElevenLabs API key was rejected. Check ELEVENLABS_API_KEY in the app's server secrets.";
    case "quota_exceeded":
      return "The ElevenLabs account is out of credits. Add credits, then try again.";
    case "rate_limited":
      return "Word alignment is busy right now. Please try again in a minute.";
    case "service_error":
      return "The word alignment service is having trouble. Please try again later.";
    case "no_match":
      return "The words couldn't be matched to this recording. Check the lyrics and try again.";
    case "file_too_large":
      return "This audio file is too large for word alignment.";
    case "audio_unavailable":
      return "Couldn't load the saved audio for this song.";
    default:
      return "Word alignment didn't work this time. Please try again.";
  }
}

/** Requests audio-based word timings for a saved song's current transcript. */
export async function alignSavedSong(
  songId: string,
  deviceId: string,
  signal?: AbortSignal,
): Promise<WordAlignmentResult> {
  const res = await fetch("/api/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: songId, deviceId, action: "align" }),
    signal: signal ?? null,
  });
  const body = (await res.json().catch(() => ({}))) as {
    error?: string;
    lyrics?: SyncedLyrics;
    aligned?: boolean;
    reason?: WordAlignmentFailure;
  };
  if (!res.ok || !body.lyrics) throw new Error(body.error ?? "Word alignment failed.");
  return {
    lyrics: body.lyrics,
    aligned: Boolean(body.aligned),
    ...(body.reason ? { reason: body.reason } : {}),
  };
}
