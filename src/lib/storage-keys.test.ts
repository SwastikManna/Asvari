import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LEGACY_STORAGE_KEYS, readWithLegacy, STORAGE_KEYS } from "./storage-keys.ts";

const fakeStorage = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    data,
  };
};

describe("readWithLegacy", () => {
  it("copies the old device id to the new key and keeps the old one", () => {
    const storage = fakeStorage({ [LEGACY_STORAGE_KEYS.device]: "old-id" });
    assert.equal(readWithLegacy(storage, STORAGE_KEYS.device, LEGACY_STORAGE_KEYS.device), "old-id");
    assert.equal(storage.data.get(STORAGE_KEYS.device), "old-id");
    assert.equal(storage.data.get(LEGACY_STORAGE_KEYS.device), "old-id");
  });

  it("prefers the new key when both exist", () => {
    const storage = fakeStorage({ [LEGACY_STORAGE_KEYS.device]: "old-id", [STORAGE_KEYS.device]: "new-id" });
    assert.equal(readWithLegacy(storage, STORAGE_KEYS.device, LEGACY_STORAGE_KEYS.device), "new-id");
  });

  it("returns null when neither exists", () => {
    assert.equal(readWithLegacy(fakeStorage(), STORAGE_KEYS.device, LEGACY_STORAGE_KEYS.device), null);
  });

  it("still returns the old value when the new key can't be written", () => {
    const storage = { getItem: (key: string) => (key === LEGACY_STORAGE_KEYS.device ? "old-id" : null), setItem: () => { throw new Error("full"); } };
    assert.equal(readWithLegacy(storage, STORAGE_KEYS.device, LEGACY_STORAGE_KEYS.device), "old-id");
  });
});
