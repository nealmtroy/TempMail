import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error plain JS module that runs on Cloudflare
import worker from "../../worker/email-worker.js";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { initDatabase, listEmailsByRecipient } from "./db";
import { MAX_EMAIL_BYTES } from "./smtp";

const SECRET = "worker-secret";
const env = { INGEST_URL: "https://mail.test/inbound/cloudflare", INGEST_SECRET: SECRET };
const RAW =
  "From: iQIYI <no-reply@iq.com>\r\nTo: a@example.com\r\nSubject: Kode\r\n" +
  "Date: Sun, 27 Dec 2026 17:29:53 +0000\r\n\r\n123456\r\n";

function setup(cfInboundSecret: string | undefined = SECRET) {
  const db = initDatabase(":memory:");
  const config = {
    ...loadConfig(),
    allowedDomains: ["example.com"],
    autoDiscoverMx: false,
    cfInboundSecret,
  };
  return { db, app: createApp(db, config) };
}

function mail(to = "a@example.com", raw = RAW, rawSize = raw.length) {
  return {
    to,
    from: "bounce@iq.com",
    rawSize,
    raw: new Response(raw).body,
    setReject: vi.fn(),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("Cloudflare Email Worker -> /inbound/cloudflare", () => {
  it("stores the mail and logs the path without the address", async () => {
    const { db, app } = setup();
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => app.request(url, init));
    const message = mail();
    await worker.email(message, env);

    expect(message.setReject).not.toHaveBeenCalled();
    const [stored] = listEmailsByRecipient(db, "a@example.com");
    expect(stored).toMatchObject({ subject: "Kode", sender_address: "no-reply@iq.com" });
    const line = log.mock.calls.map(String).find((l) => l.startsWith("[Mail]"));
    expect(line).toContain("path=cloudflare domain=example.com sender=iq.com");
    expect(line).not.toContain("@");
    log.mockRestore();
  });

  it("stores once when the reply to the first attempt is lost", async () => {
    const { db, app } = setup();
    let calls = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const response = await app.request(url, init);
      if (++calls === 1) throw new TypeError("connection lost");
      return response;
    });
    await worker.email(mail(), env);
    expect(calls).toBe(2);
    expect(listEmailsByRecipient(db, "a@example.com")).toHaveLength(1);
  });

  it.each([
    ["server down", async () => new Response("", { status: 502 })],
    ["wrong secret", async () => new Response("", { status: 401 })],
    ["network error", async () => Promise.reject(new TypeError("x"))],
  ])("throws so the sender retries: %s", async (_name, fetchMock) => {
    vi.stubGlobal("fetch", fetchMock);
    const message = mail();
    await expect(worker.email(message, env)).rejects.toThrow(/did not accept/);
    expect(message.setReject).not.toHaveBeenCalled();
  });

  it("rejects unknown domains and oversized mail for good", async () => {
    const { app } = setup();
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => app.request(url, init));
    for (const message of [
      mail("a@gmail.com"),
      mail("bad%zz@example.com"),
      mail("a@example.com", RAW, MAX_EMAIL_BYTES + 1),
    ]) {
      await worker.email(message, env);
      expect(message.setReject).toHaveBeenCalledOnce();
    }
  });

  it("enforces the secret, the size limit and the off switch", async () => {
    const { app } = setup();
    const post = (target: typeof app, secret: string, body: string) =>
      target.request("/inbound/cloudflare", {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}` },
        body,
      });
    expect((await post(app, "nope", RAW)).status).toBe(401);
    expect((await post(app, SECRET, "x".repeat(MAX_EMAIL_BYTES + 1))).status).toBe(413);
    expect((await post(setup("").app, "", RAW)).status).toBe(404);
  });
});
