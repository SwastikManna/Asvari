import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildEvent, parseStack, scrub, shouldIgnore } from "./sentry.ts";

describe("scrub", () => {
  it("replaces ids and trims length", () => {
    assert.equal(scrub("song 3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab failed"), "song <id> failed");
    assert.equal(scrub("x".repeat(50), 10).length, 10);
  });
});

describe("shouldIgnore", () => {
  it("ignores client errors, redirects, not-found and aborts but keeps real failures", () => {
    assert.equal(shouldIgnore(new Response(null, { status: 404 })), true);
    assert.equal(shouldIgnore(new Response(null, { status: 500 })), false);
    assert.equal(shouldIgnore({ statusCode: 403 }), true);
    assert.equal(shouldIgnore({ isRedirect: true }), true);
    assert.equal(shouldIgnore({ isNotFound: true }), true);
    assert.equal(shouldIgnore(Object.assign(new Error("x"), { name: "AbortError" })), true);
    assert.equal(shouldIgnore(new Error("ResizeObserver loop limit exceeded")), true);
    assert.equal(shouldIgnore(new Error("boom")), false);
  });
});

describe("parseStack", () => {
  it("parses V8 frames and orders them oldest first", () => {
    const frames = parseStack("Error: x\n    at inner (https://a.test/app.js:10:5)\n    at https://a.test/app.js:20:1");
    assert.equal(frames.length, 2);
    assert.equal(frames[0]?.lineno, 20);
    assert.equal(frames[1]?.function, "inner");
  });
  it("parses Firefox frames and returns [] for nothing", () => {
    assert.equal(parseStack("fn@https://a.test/app.js:3:4")[0]?.colno, 4);
    assert.deepEqual(parseStack(undefined), []);
  });
});

describe("buildEvent", () => {
  it("builds a scrubbed error event without personal data", () => {
    const event = buildEvent(new Error("no song 3f2b8c1e-aaaa-4bbb-8ccc-0123456789ab"), { where: "test", skipped: undefined }, 1000);
    assert.equal(event.timestamp, 1);
    assert.equal(event.event_id.length, 32);
    assert.equal(event.exception.values[0]?.value, "no song <id>");
    assert.equal(event.tags["where"], "test");
    assert.equal("skipped" in event.tags, false);
    assert.equal(event.tags.runtime, "server");
  });
});
