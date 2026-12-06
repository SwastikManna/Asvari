import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { DeviceIdSchema } from "@/lib/device-id-schema";
import type { Song } from "@/types/song";
import type { Lyrics } from "@/types/lyrics";
import { normalizeSongSearch } from "@/lib/song-constraints";

const DeviceInput = z.object({ deviceId: DeviceIdSchema });
const SongInput = DeviceInput.extend({ id: z.string().uuid() });

export interface LibrarySong extends Song {
  lineCount: number;
  bpm: number | null;
  /** True when the saved lyrics already have word timings measured from the audio. */
  wordsAligned?: boolean;
}

export type LibrarySort = "newest" | "oldest" | "title";

const LibraryPageInput = DeviceInput.extend({
  offset: z.number().int().min(0).max(20_000).default(0),
  limit: z.number().int().min(1).max(100).default(40),
  query: z.string().max(100).default(""),
  sort: z.enum(["newest", "oldest", "title"]).default("newest"),
});

export interface LibraryPage {
  songs: LibrarySong[];
  hasMore: boolean;
}

/** Latest three songs for the homepage player; the library uses paged search below. */
export const listSongsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => DeviceInput.parse(d))
  .handler(async ({ data }): Promise<LibrarySong[]> => {
    const { admin, toSong } = await import("./songs.server");
    const db = await admin();
    const { data: rows, error } = await db
      .from("songs" as never)
      .select("*")
      .eq("device_id", data.deviceId)
      .order("created_at", { ascending: false })
      .limit(3);
    if (error) throw new Error(error.message);
    return ((rows ?? []) as import("./songs.server").SongRow[]).map((r) => ({
      ...toSong(r, ""),
      lineCount: (r.lyrics as { lines?: unknown[] } | null)?.lines?.length ?? 0,
      wordsAligned: (r.lyrics as { wordTimingSource?: string } | null)?.wordTimingSource === "audio-aligned",
      bpm: (r.lyrics as { bpm?: number; beatGrid?: { bpm?: number } } | null)?.beatGrid?.bpm
        ?? (r.lyrics as { bpm?: number } | null)?.bpm
        ?? null,
    }));
  });

/** Searchable, ordered library paging keeps large collections responsive. */
export const listSongsPageFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => LibraryPageInput.parse(d))
  .handler(async ({ data }): Promise<LibraryPage> => {
    const { admin, toSong } = await import("./songs.server");
    const db = await admin();
    const search = normalizeSongSearch(data.query);
    let request = db
      .from("songs" as never)
      .select("*")
      .eq("device_id", data.deviceId);
    if (search) request = request.or(`title.ilike.%${search}%,artist.ilike.%${search}%`);
    const orderColumn = data.sort === "title" ? "title" : "created_at";
    const ascending = data.sort !== "newest";
    let ordered = request.order(orderColumn, { ascending });
    if (data.sort === "title") ordered = ordered.order("created_at", { ascending: false });
    const { data: rows, error } = await ordered
      .order("id", { ascending: true })
      .range(data.offset, data.offset + data.limit);
    if (error) throw new Error(error.message);

    const pageRows = (rows ?? []) as import("./songs.server").SongRow[];
    return {
      songs: pageRows.slice(0, data.limit).map((row) => ({
        ...toSong(row, ""),
        lineCount: (row.lyrics as { lines?: unknown[] } | null)?.lines?.length ?? 0,
        wordsAligned: (row.lyrics as { wordTimingSource?: string } | null)?.wordTimingSource === "audio-aligned",
        bpm: (row.lyrics as { bpm?: number; beatGrid?: { bpm?: number } } | null)?.beatGrid?.bpm
          ?? (row.lyrics as { bpm?: number } | null)?.bpm
          ?? null,
      })),
      hasMore: pageRows.length > data.limit,
    };
  });

export const getSongFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SongInput.parse(d))
  .handler(async ({ data }): Promise<{ song: Song; lyrics: Lyrics | null } | null> => {
    const { getOwnedRow, signedUrlForRow, toSong } = await import("./songs.server");
    const row = await getOwnedRow(data.id, data.deviceId);
    if (!row) return null;
    const url = await signedUrlForRow(row);
    const lyrics: Lyrics | null = row.lyrics
      ? {
          id: `lyrics_${row.id}`,
          songId: row.id,
          language: row.language ?? "en",
          source: (row.lyrics_source as Lyrics["source"]) ?? "AI_TRANSCRIPTION",
          synchronizedLyrics: row.lyrics as Lyrics["synchronizedLyrics"],
        }
      : null;
    return { song: toSong(row, url), lyrics };
  });

export const setSongDurationFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SongInput.extend({ duration: z.number().positive() }).parse(d))
  .handler(async ({ data }) => {
    const { admin } = await import("./songs.server");
    const db = await admin();
    await db
      .from("songs" as never)
      .update({ duration: Math.round(data.duration) } as never)
      .eq("id", data.id)
      .eq("device_id", data.deviceId);
    return { ok: true };
  });

export const deleteSongFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => SongInput.parse(d))
  .handler(async ({ data }) => {
    const { admin, getOwnedRow, BUCKET } = await import("./songs.server");
    const row = await getOwnedRow(data.id, data.deviceId);
    if (!row) return { ok: true };
    const db = await admin();
    const { error: deleteError } = await db
      .from("songs" as never)
      .delete()
      .eq("id", data.id)
      .eq("device_id", data.deviceId);
    if (deleteError) throw new Error(deleteError.message);

    const { error: storageError } = await db.storage.from(BUCKET).remove([row.file_path]);
    if (storageError) console.error("[songs] Deleted song record, but could not remove its audio file:", storageError);
    return { ok: true };
  });

const WordSchema = z.object({ text: z.string().max(200), start: z.number(), end: z.number() });
const LineSchema = z.object({
  id: z.string().max(200),
  text: z.string().max(2000),
  start: z.number(),
  end: z.number(),
  words: z.array(WordSchema).max(200).optional(),
  translations: z.record(z.string().max(35), z.string().max(4000)).optional(),
  romanization: z.string().max(2000).optional(),
});
const BeatGridSchema = z.object({
  bpm: z.number().min(30).max(300),
  beats: z.array(z.number().nonnegative()).max(20_000),
  confidence: z.number().min(0).max(1),
});
const LyricsSchema = z.object({
  language: z.string().max(20),
  lines: z.array(LineSchema).max(2000),
  wordTimingSource: z.enum(["audio-aligned", "line-only"]).optional(),
  beatGrid: BeatGridSchema.optional(),
});

/** Saves re-aligned (beat-synced) lyrics for a song. */
export const saveAlignedLyricsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    SongInput.extend({
      lyrics: LyricsSchema,
      bpm: z.number().nullable(),
      beatGrid: BeatGridSchema.nullable().optional(),
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { admin, getOwnedRow } = await import("./songs.server");
    const row = await getOwnedRow(data.id, data.deviceId);
    if (!row) throw new Error("Song not found");
    const db = await admin();
    const { error } = await db
      .from("songs" as never)
      .update({ lyrics: { ...data.lyrics, bpm: data.bpm, beatGrid: data.beatGrid ?? undefined } } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Saves lyrics edited by hand in the editor. */
export const saveEditedLyricsFn = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) =>
    SongInput.extend({
      lyrics: LyricsSchema,
    }).parse(d),
  )
  .handler(async ({ data }) => {
    const { admin, getOwnedRow } = await import("./songs.server");
    const row = await getOwnedRow(data.id, data.deviceId);
    if (!row) throw new Error("Song not found");
    const db = await admin();
    const { error } = await db
      .from("songs" as never)
      .update({ lyrics: data.lyrics, lyrics_source: "MANUAL", processing_status: "READY", error_message: null } as never)
      .eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true };
  });
