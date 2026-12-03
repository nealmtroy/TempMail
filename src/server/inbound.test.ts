import { describe, expect, it } from "vitest";
import { buildSnippet, saveInboundEmail } from "./inbound";
import { initDatabase, listDomainsFromDb, listEmailsByRecipient } from "./db";
import type { AppConfig } from "./config";

const testConfig: AppConfig = {
  port: 3000,
  smtpPort: 2525,
  enableSmtp: false,
  dbPath: ":memory:",
  privateApiKey: "test-key",
  bffSessionSecret: "test-secret",
  allowedDomains: ["example.com"],
  mxHost: "mx.domainkamu.com",
  mxTargetSuffixes: ["mx.domainkamu.com"],
  autoDiscoverMx: true,
  retentionHours: 168,
};

describe("buildSnippet", () => {
  it("uses plain text and collapses whitespace", () => {
    expect(buildSnippet("  Hello   \n\n world!  ", "<p>Ignored</p>")).toBe(
      "Hello world!"
    );
  });

  it("strips HTML tags and scripts when plain text is empty", () => {
    const html =
      "<style>body{color:red}</style><script>alert(1)</script><p>Your code is <b>123456</b>.</p>";
    expect(buildSnippet("", html)).toBe("Your code is 123456.");
  });
});

describe("saveInboundEmail (SQLite)", () => {
  it("saves email for allowed domain in SQLite", async () => {
    const db = initDatabase(":memory:");
    const res = await saveInboundEmail(db, testConfig, {
      to: "User@Example.COM",
      from: "sender@gmail.com",
      subject: "Hello VPS",
      text: "Testing SQLite storage",
    });

    expect(res.recipient).toBe("user@example.com");
    const emails = listEmailsByRecipient(db, "user@example.com");
    expect(emails).toHaveLength(1);
    expect(emails[0].subject).toBe("Hello VPS");
  });

  it("rejects disallowed domain (e.g. gmail.com open-relay probe)", async () => {
    const db = initDatabase(":memory:");
    await expect(
      saveInboundEmail(
        db,
        { ...testConfig, autoDiscoverMx: false },
        {
          to: "victim@gmail.com",
          from: "spammer@evil.com",
          subject: "Spam",
          text: "Relay probe",
        }
      )
    ).rejects.toThrow(/not allowed/i);
    expect(listDomainsFromDb(db)).toEqual([]);
  });
});
