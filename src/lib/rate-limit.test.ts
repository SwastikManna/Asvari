import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clientIp, rateLimit } from "./rate-limit.ts";
import { DEVICE_ID_PATTERN, isDeviceId } from "./device-id.ts";

describe("rateLimit", () => {
  it("allows up to the limit, then blocks until the window passes", () => {
    const key = `test:${Math.random()}`;
    assert.equal(rateLimit(key, 2, 1000, 0).ok, true);
    assert.equal(rateLimit(key, 2, 1000, 100).ok, true);
    const blocked = rateLimit(key, 2, 1000, 200);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.retryAfterSeconds, 1);
    assert.equal(rateLimit(key, 2, 1000, 1001).ok, true);
  });

  it("counts each key separately", () => {
    const a = `a:${Math.random()}`;
    const b = `b:${Math.random()}`;
    assert.equal(rateLimit(a, 1, 1000, 0).ok, true);
    assert.equal(rateLimit(a, 1, 1000, 1).ok, false);
    assert.equal(rateLimit(b, 1, 1000, 1).ok, true);
  });
});

describe("clientIp", () => {
  it("uses the first forwarded address", () => {
    const request = new Request("https://example.com", { headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" } });
    assert.equal(clientIp(request), "203.0.113.5");
  });
  it("returns null when no address header is present", () => {
    assert.equal(clientIp(new Request("https://example.com")), null);
  });
});

describe("isDeviceId", () => {
  it("accepts random UUIDs only", () => {
    assert.equal(isDeviceId(crypto.randomUUID()), true);
    assert.equal(isDeviceId("12345678"), false);
    assert.equal(isDeviceId("../../etc/passwd"), false);
    assert.equal(isDeviceId(`${crypto.randomUUID()}/x`), false);
    assert.equal(isDeviceId(undefined), false);
    assert.ok(DEVICE_ID_PATTERN.test("00000000-0000-4000-8000-000000000000"));
  });
});
