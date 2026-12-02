import { describe, expect, it } from "vitest";
import {
  createSessionToken,
  getAllowedDomains,
  parseAndValidateEmail,
  verifyPrivateApiKey,
  verifySessionToken,
} from "./auth";

describe("getAllowedDomains", () => {
  it("parses comma-separated domains into normalized lowercase list", () => {
    expect(getAllowedDomains(" Example.COM, tempmail.dev , ")).toEqual([
      "example.com",
      "tempmail.dev",
    ]);
  });

  it("returns empty array when undefined", () => {
    expect(getAllowedDomains(undefined)).toEqual([]);
  });
});

describe("parseAndValidateEmail", () => {
  const allowed = ["example.com", "tempmail.local"];

  it("accepts valid email in allowed domain", () => {
    const res = parseAndValidateEmail("User.Name%2B1@Example.COM", allowed);
    expect(res).toEqual({
      valid: true,
      email: "user.name+1@example.com",
      local: "user.name+1",
      domain: "example.com",
    });
  });

  it("rejects invalid email format", () => {
    expect(parseAndValidateEmail("not-an-email", allowed).valid).toBe(false);
  });

  it("rejects disallowed domain", () => {
    expect(parseAndValidateEmail("user@evil.com", allowed).valid).toBe(false);
  });
});

describe("verifyPrivateApiKey", () => {
  it("accepts matching Bearer token", () => {
    expect(verifyPrivateApiKey("Bearer secret-123", "secret-123")).toBe(true);
  });

  it("rejects missing or mismatched token", () => {
    expect(verifyPrivateApiKey(undefined, "secret-123")).toBe(false);
    expect(verifyPrivateApiKey("Basic secret-123", "secret-123")).toBe(false);
    expect(verifyPrivateApiKey("Bearer wrong", "secret-123")).toBe(false);
  });
});

describe("BFF HMAC session tokens", () => {
  const secret = "super-secret-signing-key";

  it("creates and verifies a valid non-expired token", async () => {
    const now = 1_700_000_000;
    const token = await createSessionToken(secret, 900, now);
    expect(await verifySessionToken(token, secret, now + 100)).toBe(true);
  });

  it("rejects expired token", async () => {
    const now = 1_700_000_000;
    const token = await createSessionToken(secret, 60, now);
    expect(await verifySessionToken(token, secret, now + 61)).toBe(false);
  });

  it("rejects tampered token", async () => {
    const now = 1_700_000_000;
    const token = await createSessionToken(secret, 900, now);
    const tampered = token.replace(String(now + 900), String(now + 9999));
    expect(await verifySessionToken(tampered, secret, now)).toBe(false);
  });
});
