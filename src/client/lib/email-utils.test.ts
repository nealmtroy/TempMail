import { describe, expect, it } from "vitest";
import { generateRandomLocalPart } from "./email-utils";

describe("generateRandomLocalPart", () => {
  it("generates one of the three expected username formats", () => {
    const pattern = /^([a-z]+-[a-z]+\d{4}|[a-z]+\d{4}|[a-z]+_[a-z]+\d{4})$/;
    for (let i = 0; i < 50; i++) {
      expect(generateRandomLocalPart()).toMatch(pattern);
    }
  });
});
