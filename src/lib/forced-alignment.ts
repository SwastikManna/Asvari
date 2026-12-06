import type { LyricLine, LyricWord } from "@/types/lyrics";

interface ProviderWord {
  text?: unknown;
  start?: unknown;
  end?: unknown;
}

interface ProviderResponse {
  words?: unknown;
}

const finite = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

/** Why word alignment didn't produce word timings. */
export type AlignmentFailureReason =
  | "auth_failed"
  | "quota_exceeded"
  | "rate_limited"
  | "service_error"
  | "no_match";

export class AlignmentError extends Error {
  readonly reason: AlignmentFailureReason;
  constructor(reason: AlignmentFailureReason, message: string) {
    super(message);
    this.name = "AlignmentError";
    this.reason = reason;
  }
}

/**
 * Compare transcript tokens while ignoring case, punctuation, symbols and
 * invisible format characters (zero-width joiners, BOMs and the like).
 */
function tokenKey(value: string): string {
  return value.normalize("NFKC").toLocaleLowerCase().replace(/[\p{P}\p{S}\p{Z}\p{Cf}\s]/gu, "");
}

/** Upper bound on how many pieces we merge when two tokenisations disagree. */
const MAX_JOIN = 200;

export function mapProviderWords(
  lines: LyricLine[],
  providerWords: ProviderWord[],
  duration: number,
): LyricLine[] | null {
  const expected = lines.map((line) => line.text.split(/\s+/u).filter(Boolean));
  const actual = providerWords
    .filter((word) => typeof word.text === "string" && finite(word.start) && finite(word.end) && word.end > word.start)
    .map((word) => ({ text: word.text as string, start: word.start as number, end: word.end as number }))
    .filter((word) => tokenKey(word.text));
  const flatExpected = expected.flat();
  if (!flatExpected.length || !actual.length) return null;

  const mapped: LyricWord[] = [];
  let expectedIndex = 0;
  let actualIndex = 0;

  while (expectedIndex < flatExpected.length) {
    const target = tokenKey(flatExpected[expectedIndex]!);
    if (!target) {
      // Symbol-only tokens ("♪", "—") are never sent back by the provider. Borrow the
      // timing of the neighbouring word so they never break the match.
      const neighbour = mapped[mapped.length - 1] ?? actual[actualIndex];
      if (!neighbour) return null;
      mapped.push({ text: flatExpected[expectedIndex]!, start: neighbour.start, end: neighbour.end });
      expectedIndex++;
      continue;
    }
    if (actualIndex >= actual.length) return null;
    const current = tokenKey(actual[actualIndex]!.text);
    if (target === current) {
      const word = actual[actualIndex]!;
      mapped.push({ text: flatExpected[expectedIndex]!, start: word.start, end: word.end });
      expectedIndex++;
      actualIndex++;
      continue;
    }

    // Some transcribers split contractions or attach punctuation differently.
    // Join pieces only when the resulting text matches exactly (also covers CJK,
    // where the provider returns characters or short words for one written token).
    let joinedActual = "";
    let actualCount = 0;
    while (actualIndex + actualCount < actual.length && actualCount < MAX_JOIN && target.startsWith(joinedActual)) {
      joinedActual += tokenKey(actual[actualIndex + actualCount]!.text);
      actualCount++;
      if (joinedActual === target) break;
    }
    if (joinedActual === target) {
      const group = actual.slice(actualIndex, actualIndex + actualCount);
      mapped.push({
        text: flatExpected[expectedIndex]!,
        start: Math.min(...group.map((word) => word.start)),
        end: Math.max(...group.map((word) => word.end)),
      });
      expectedIndex++;
      actualIndex += actualCount;
      continue;
    }

    // Conversely, a provider may combine adjacent transcript words into one.
    let joinedExpected = "";
    let expectedCount = 0;
    while (expectedIndex + expectedCount < flatExpected.length && expectedCount < MAX_JOIN && current.startsWith(joinedExpected)) {
      joinedExpected += tokenKey(flatExpected[expectedIndex + expectedCount]!);
      expectedCount++;
      if (joinedExpected === current) break;
    }
    if (joinedExpected === current) {
      const word = actual[actualIndex]!;
      for (let offset = 0; offset < expectedCount; offset++) {
        mapped.push({ text: flatExpected[expectedIndex + offset]!, start: word.start, end: word.end });
      }
      expectedIndex += expectedCount;
      actualIndex++;
      continue;
    }
    return null;
  }

  if (expectedIndex !== flatExpected.length || actualIndex !== actual.length || mapped.length !== flatExpected.length) return null;

  const maximum = duration > 0 ? duration : Infinity;
  let cursor = 0;
  const alignedLines: LyricLine[] = [];
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex++) {
    const line = lines[lineIndex]!;
    const words = mapped.slice(cursor, cursor + expected[lineIndex]!.length).map((word) => ({
      ...word,
      start: Math.max(0, Math.min(word.start, maximum)),
      end: Math.max(0, Math.min(word.end, maximum)),
    }));
    cursor += expected[lineIndex]!.length;
    const usable = words.filter((word) => word.end > word.start);
    if (usable.length !== words.length || words.length === 0) return null;
    alignedLines.push({
      ...line,
      start: Math.min(...words.map((word) => word.start)),
      end: Math.max(...words.map((word) => word.end)),
      words,
    });
  }
  return alignedLines;
}

/** Ask ElevenLabs to locate each transcript word in the uploaded audio. */
export async function forceAlignLyricsToAudio({
  audio,
  fileName,
  lines,
  duration,
  apiKey,
  signal,
}: {
  audio: Blob;
  fileName: string;
  lines: LyricLine[];
  duration: number;
  apiKey: string;
  signal?: AbortSignal;
}): Promise<LyricLine[]> {
  const form = new FormData();
  form.append("file", audio, fileName);
  form.append("text", lines.map((line) => line.text).join("\n"));

  const response = await fetch("https://api.elevenlabs.io/v1/forced-alignment", {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    const detail = (await response.text().catch(() => "")).slice(0, 300);
    const status = response.status;
    const quota = status === 402 || /quota|credit/i.test(detail);
    const reason: AlignmentFailureReason = quota
      ? "quota_exceeded"
      : status === 401 || status === 403
        ? "auth_failed"
        : status === 429
          ? "rate_limited"
          : "service_error";
    throw new AlignmentError(reason, `Word alignment service returned ${status}. ${detail}`.trim());
  }
  const result = (await response.json().catch(() => null)) as ProviderResponse | null;
  if (!Array.isArray(result?.words)) {
    throw new AlignmentError("service_error", "Word alignment service returned an unexpected response.");
  }
  const aligned = mapProviderWords(lines, result.words as ProviderWord[], duration);
  if (!aligned) throw new AlignmentError("no_match", "The provider's words could not be matched to the lyrics.");
  return aligned;
}
