import type { Song, ProcessingStatus } from "@/types/song";
import type { SyncedLyrics } from "@/types/lyrics";

export const BUCKET = "songs";
export const SIGNED_URL_TTL = 60 * 60 * 6;
/** Links handed to listeners of a shared song expire much sooner, so unsharing takes effect quickly. */
export const PUBLIC_SIGNED_URL_TTL = 60 * 60;

export interface SongRow {
  id: string;
  device_id: string;
  title: string;
  artist: string;
  duration: number | string;
  file_path: string;
  file_name: string;
  file_size: number;
  processing_status: string;
  lyrics: unknown;
  lyrics_source: string | null;
  language: string | null;
  error_message: string | null;
  created_at: string;
}

export async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

export function toSong(row: SongRow, url: string): Song {
  return {
    id: row.id,
    // The library id is a credential. It never goes back to the browser inside a song.
    userId: "",
    title: row.title,
    artist: row.artist,
    duration: Number(row.duration) || 0,
    originalFileUrl: url,
    audioFileUrl: url,
    coverImageUrl: null,
    processingStatus: row.processing_status as ProcessingStatus,
    createdAt: row.created_at,
  };
}

export async function getOwnedRow(id: string, deviceId: string): Promise<SongRow | null> {
  const db = await admin();
  const { data, error } = await db
    .from("songs" as never)
    .select("*")
    .eq("id", id)
    .eq("device_id", deviceId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as SongRow | null) ?? null;
}

export async function signedUrl(path: string, ttl = SIGNED_URL_TTL) {
  const db = await admin();
  const { data } = await db.storage.from(BUCKET).createSignedUrl(path, ttl);
  return data?.signedUrl ?? "";
}

/**
 * Older uploads were stored under `<library id>/<song id>.<ext>`, and a signed link
 * contains that path, so handing out a link (above all on a share page) revealed the
 * library id. Move such files to a path that doesn't contain it.
 */
export async function opaqueFilePath(row: SongRow): Promise<string> {
  // Any path whose first folder is a library id (the song's own, or one it was merged from).
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\//i.test(row.file_path)) return row.file_path;
  const db = await admin();
  const extension = row.file_path.split(".").pop();
  const next = `audio/${row.id}${extension && extension !== row.file_path ? `.${extension}` : ""}`;
  const { error: moveError } = await db.storage.from(BUCKET).move(row.file_path, next);
  if (moveError) {
    // Another request may have moved it already.
    const { data: current } = await db.from("songs" as never).select("file_path").eq("id", row.id).maybeSingle();
    const path = (current as { file_path?: string } | null)?.file_path;
    if (path && path !== row.file_path) return path;
    console.error("[songs] Couldn't move audio to an opaque path:", moveError.message);
    return row.file_path;
  }
  const { error: updateError } = await db.from("songs" as never).update({ file_path: next } as never).eq("id", row.id);
  if (updateError) {
    await db.storage.from(BUCKET).move(next, row.file_path);
    console.error("[songs] Couldn't save the new audio path:", updateError.message);
    return row.file_path;
  }
  return next;
}

export async function signedUrlForRow(row: SongRow, ttl = SIGNED_URL_TTL) {
  return signedUrl(await opaqueFilePath(row), ttl);
}

export type { SyncedLyrics };
