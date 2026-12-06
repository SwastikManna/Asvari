/**
 * Browser storage keys. The app used to be called LyricFlow and stored everything under
 * `lyricflow:*`. Those values (above all the device id that links a browser to its
 * library) must survive the move to `asvari:*`, so reads fall back to the old key and copy
 * the value forward. The old key is left in place: nothing is lost if this change is rolled
 * back, and another open tab running older code keeps working.
 */
export const STORAGE_KEYS = {
  device: "asvari:device",
  autoAdvance: "asvari:auto-advance",
  queue: "asvari:queue",
  autoplay: "asvari:autoplay",
  linkedPrefix: "asvari:linked:",
} as const;

/** The previous names, only ever read. */
export const LEGACY_STORAGE_KEYS = {
  device: "lyricflow:device",
  autoAdvance: "lyricflow:auto-advance",
} as const;

/** Backup file formats: new backups use the first, restoring accepts both. */
export const LIBRARY_BACKUP_FORMAT = "asvari-library-access";
export const LEGACY_LIBRARY_BACKUP_FORMAT = "lyricflow-library-access";

/** Reads `key`, or the value saved under `legacyKey` (copying it to `key`) if there is none. */
export function readWithLegacy(storage: Pick<Storage, "getItem" | "setItem">, key: string, legacyKey: string): string | null {
  const current = storage.getItem(key);
  if (current !== null) return current;
  const legacy = storage.getItem(legacyKey);
  if (legacy === null) return null;
  try {
    storage.setItem(key, legacy);
  } catch {
    /* storage full or blocked: the legacy value is still returned */
  }
  return legacy;
}
