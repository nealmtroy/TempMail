import { describe, expect, it } from "vitest";
import { matchesMxSuffixes } from "./domains";

describe("matchesMxSuffixes", () => {
  it("matches exact custom MX host", () => {
    expect(matchesMxSuffixes(["mx.domainkamu.com"], ["mx.domainkamu.com"])).toBe(
      true
    );
  });

  it("matches subdomain MX suffix", () => {
    expect(
      matchesMxSuffixes(["mx1.domainkamu.com"], [".domainkamu.com"])
    ).toBe(true);
  });

  it("rejects unrelated MX hosts", () => {
    expect(
      matchesMxSuffixes(["aspmx.l.google.com"], ["mx.domainkamu.com"])
    ).toBe(false);
  });
});
