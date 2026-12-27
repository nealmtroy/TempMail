import fs from "node:fs";
import type { DatabaseSync } from "node:sqlite";
import tls from "node:tls";
import { SMTPServer } from "smtp-server";
import { parseAndValidateEmail } from "./auth";
import type { AppConfig } from "./config";
import { ensureDomainAllowed } from "./domains";
import { saveInboundEmail } from "./inbound";

export const MAX_EMAIL_BYTES = 10 * 1024 * 1024; // 10 MB
const CERT_CHECK_INTERVAL_MS = 60 * 1000;

function loadTlsFiles(
  certPath: string,
  keyPath: string
): { cert: Buffer; key: Buffer } | null {
  try {
    const files = {
      cert: fs.readFileSync(certPath),
      key: fs.readFileSync(keyPath),
    };
    // Throws when the files are invalid or do not belong together
    tls.createSecureContext(files);
    return files;
  } catch (err) {
    console.error(
      "[SMTP] Cannot load TLS certificate:",
      err instanceof Error ? err.message : err
    );
    return null;
  }
}

export function startSmtpServer(db: DatabaseSync, config: AppConfig): SMTPServer {
  const { smtpTlsCertPath: certPath, smtpTlsKeyPath: keyPath } = config;
  const tlsFiles = certPath && keyPath ? loadTlsFiles(certPath, keyPath) : null;

  const server = new SMTPServer({
    ...tlsFiles,
    authOptional: true,
    disabledCommands: ["AUTH"],
    size: MAX_EMAIL_BYTES,
    rejectOversized: true, // reply 552 instead of accepting oversized mail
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
      const receivedAtMs = Date.now();
      let chunks: Buffer[] = [];
      let received = 0;
      stream.on("data", (chunk: Buffer) => {
        received += chunk.length;
        if (received > MAX_EMAIL_BYTES) {
          // Keep draining the stream, but stop holding the message in memory
          chunks = [];
          return;
        }
        chunks.push(chunk);
      });
      stream.on("end", async () => {
        if (received > MAX_EMAIL_BYTES) {
          callback(new Error("Message too large")); // the server replies 552
          return;
        }
        try {
          const raw = Buffer.concat(chunks).toString("utf8");
          const from = session.envelope.mailFrom
            ? session.envelope.mailFrom.address
            : "";
          const recipients = session.envelope.rcptTo.map((r) => r.address);

          for (const to of recipients) {
            await saveInboundEmail(
              db,
              config,
              { to, from, raw },
              { arrival: { path: "smtp", receivedAtMs } }
            );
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

  if (certPath && keyPath) {
    // Pick up renewed certificates without a restart
    const onCertChange = () => {
      const renewed = loadTlsFiles(certPath, keyPath);
      if (renewed) {
        server.updateSecureContext(renewed);
        console.log("[SMTP] TLS certificate reloaded");
      }
    };
    fs.watchFile(
      certPath,
      { interval: CERT_CHECK_INTERVAL_MS, persistent: false },
      onCertChange
    );
    server.on("close", () => fs.unwatchFile(certPath, onCertChange));
  }

  return server;
}
