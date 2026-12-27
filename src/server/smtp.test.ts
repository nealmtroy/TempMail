import net, { type AddressInfo } from "node:net";
import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import type { SMTPServer } from "smtp-server";
import type { AppConfig } from "./config";
import { initDatabase, listEmailsByRecipient } from "./db";
import { MAX_EMAIL_BYTES, startSmtpServer } from "./smtp";

const config = {
  smtpPort: 0,
  allowedDomains: ["example.com"],
  mxHost: "mx.example.com",
  mxTargetSuffixes: ["mx.example.com"],
  autoDiscoverMx: false,
  retentionHours: 1,
} as AppConfig;

let server: SMTPServer | undefined;
afterEach(() => new Promise<void>((done) => (server ? server.close(done) : done())));

async function sendMail(port: number, bodyBytes: number): Promise<string> {
  const socket = net.connect(port, "127.0.0.1");
  const reply = async () => String((await once(socket, "data"))[0]);
  await reply();
  for (const cmd of [
    "HELO test",
    "MAIL FROM:<a@sender.test>",
    "RCPT TO:<user@example.com>",
    "DATA",
  ]) {
    socket.write(`${cmd}\r\n`);
    await reply();
  }
  const line = `${"x".repeat(998)}\r\n`;
  socket.write("Subject: size test\r\n\r\n");
  socket.write(line.repeat(Math.ceil(bodyBytes / line.length)));
  socket.write(".\r\n");
  const result = await reply();
  socket.destroy();
  return result;
}

describe("SMTP size limit", () => {
  it("accepts mail under the limit and rejects mail over it", async () => {
    const db = initDatabase(":memory:");
    server = startSmtpServer(db, config);
    await once(server.server, "listening");
    const { port } = server.server.address() as AddressInfo;

    expect(await sendMail(port, 1024 * 1024)).toMatch(/^250/);
    expect(await sendMail(port, MAX_EMAIL_BYTES + 1024 * 1024)).toMatch(/^552/);
    expect(listEmailsByRecipient(db, "user@example.com")).toHaveLength(1);
  });
});
