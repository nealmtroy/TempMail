import type { DatabaseSync } from "node:sqlite";
import { SMTPServer } from "smtp-server";
import type { AppConfig } from "./config";
import { saveInboundEmail } from "./inbound";

export function startSmtpServer(db: DatabaseSync, config: AppConfig): SMTPServer {
  const server = new SMTPServer({
    authOptional: true,
    disabledCommands: ["AUTH"],
    size: 10 * 1024 * 1024, // 10 MB max email size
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
