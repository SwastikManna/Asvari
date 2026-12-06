import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mapProviderWords } from "./forced-alignment.ts";
import type { LyricLine } from "../types/lyrics.ts";

const line = (text: string, index = 0): LyricLine => ({ id: `line-${index}`, text, start: 0, end: 10 }) as LyricLine;
const word = (text: string, start: number, end: number) => ({ text, start, end });
const texts = (lines: LyricLine[] | null) => lines?.map((item) => item.words?.map((w) => w.text).join(" "));

describe("mapProviderWords", () => {
  it("maps words onto their lines with the provider's timings", () => {
    const result = mapProviderWords([line("Hello world"), line("Again", 1)], [word("Hello", 0, 1), word("world", 1, 2), word("Again", 2, 3)], 10);
    assert.deepEqual(texts(result), ["Hello world", "Again"]);
    assert.equal(result?.[0]?.start, 0);
    assert.equal(result?.[1]?.end, 3);
  });

  it("ignores case and punctuation differences", () => {
    const result = mapProviderWords([line("Don't STOP, believing!")], [word("dont", 0, 1), word("stop", 1, 2), word("believing", 2, 3)], 10);
    assert.deepEqual(texts(result), ["Don't STOP, believing!"]);
  });

  it("keeps a line that ends with a symbol-only token", () => {
    const result = mapProviderWords([line("Hello world ♪")], [word("Hello", 0, 1), word("world", 1, 2)], 10);
    assert.deepEqual(texts(result), ["Hello world ♪"]);
    assert.equal(result?.[0]?.words?.[2]?.end, 2);
  });

  it("keeps symbol-only tokens in the middle, at the start and on their own line", () => {
    assert.ok(mapProviderWords([line("Hello — world")], [word("Hello", 0, 1), word("world", 1, 2)], 10));
    assert.ok(mapProviderWords([line("♪ Hi")], [word("Hi", 0, 1)], 10));
    assert.ok(mapProviderWords([line("Hi"), line("♪", 1), line("Yo", 2)], [word("Hi", 0, 1), word("Yo", 2, 3)], 10));
  });

  it("ignores zero-width characters", () => {
    const result = mapProviderWords([line("क्‍या है")], [word("क्या", 0, 1), word("है", 1, 2)], 10);
    assert.equal(result?.[0]?.words?.length, 2);
    assert.ok(mapProviderWords([line("﻿namaste‌ duniya")], [word("namaste", 0, 1), word("duniya", 1, 2)], 10));
  });

  it("matches Chinese and Japanese lines the provider returns piece by piece", () => {
    const chinese = "我爱你们很多";
    const result = mapProviderWords([line(chinese)], [...chinese].map((char, i) => word(char, i, i + 1)), 10);
    assert.equal(result?.[0]?.words?.[0]?.start, 0);
    assert.equal(result?.[0]?.words?.[0]?.end, 6);
    assert.ok(mapProviderWords([line("君の名は")], [word("君", 0, 1), word("の", 1, 2), word("名", 2, 3), word("は", 3, 4)], 10));
  });

  it("joins words the provider split, like contractions", () => {
    const result = mapProviderWords([line("don't stop")], [word("don", 0, 1), word("'t", 1, 2), word("stop", 2, 3)], 10);
    assert.equal(result?.[0]?.words?.[0]?.end, 2);
  });

  it("clamps timings to the song length", () => {
    const result = mapProviderWords([line("late")], [word("late", 9, 14)], 10);
    assert.equal(result?.[0]?.words?.[0]?.end, 10);
  });

  it("returns null when the words don't match, so callers fall back to line sync", () => {
    assert.equal(mapProviderWords([line("foo bar")], [word("foo", 0, 1), word("baz", 1, 2)], 10), null);
    assert.equal(mapProviderWords([line("foo")], [word("foo", 0, 1), word("extra", 1, 2)], 10), null);
    assert.equal(mapProviderWords([line("foo bar")], [word("foo", 0, 1)], 10), null);
    assert.equal(mapProviderWords([line("foo")], [], 10), null);
  });
});
