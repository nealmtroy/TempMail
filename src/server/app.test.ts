import { describe, expect, it } from "vitest";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { initDatabase } from "./db";

describe("security headers", () => {
  it.each(["/", "/bff/domains", "/api/v1/domains"])("are set on %s", async (url) => {
    const app = createApp(initDatabase(":memory:"), loadConfig());
    const { headers } = await app.request(url);
    const csp = headers.get("content-security-policy") ?? "";
    expect(csp).toContain("script-src 'self';");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(headers.get("x-frame-options")).toBe("DENY");
    expect(headers.get("strict-transport-security")).toBe("max-age=31536000");
    expect(headers.get("x-content-type-options")).toBe("nosniff");
  });
});
