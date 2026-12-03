import type { DatabaseSync } from "node:sqlite";
import { SMTPServer } from "smtp-server";
import { parseAndValidateEmail } from "./auth";
import type { AppConfig } from "./config";
import { ensureDomainAllowed } from "./domains";
import { saveInboundEmail } from "./inbound";

export function startSmtpServer(db: DatabaseSync, config: AppConfig): SMTPServer {
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["AUTH"],
    size: 10 * 1024 * 1024, // 10 MB max email size
    async onRcptTo(address, _session, callback) {
      try {
        const validation = parseAndValidateEmail(address.address, []);
        if (!validation.valid) {
          callback(new Error("550 Invalid recipient address"));
          return;
        }
        const allowed = await ensureDomainAllowed(db, validation.domain, config);
        if (!allowed) {
          callback(
            new Error(
              `550 Relay access denied: MX for ${validation.domain} does not point to ${config.mxHost}`
            )
          );
          return;
        }
        callback();
      } catch {
        callback(new Error("451 Temporary lookup failure"));
      }
    },
    onData(stream, session, callback) {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("end", async () => {
        try {
          const raw = Buffer.concat(chunks).toString("utf8");
          const from = session.envelope.mailFrom
            ? session.envelope.mailFrom.address
            : "";
          const recipients = session.envelope.rcptTo.map((r) => r.address);

          for (const to of recipients) {
            await saveInboundEmail(db, config, { to, from, raw });
          }
          callback();
        } catch (err) {
          console.error("SMTP inbound error:", err);
          callback(new Error("Temporary local failure"));
        }
      });
    },
  });

  server.listen(config.smtpPort, "0.0.0.0", () => {
    console.log(`[SMTP] Listening on 0.0.0.0:${config.smtpPort}`);
  });

  server.on("error", (err) => {
    console.error("[SMTP] Server error:", err.message);
  });

  return server;
}
