import { serve } from "@hono/node-server";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { deleteExpiredEmails, initDatabase } from "./db";
import { startSmtpServer } from "./smtp";

const config = loadConfig();
const db = initDatabase(config.dbPath);
const app = createApp(db, config);

serve({ fetch: app.fetch, port: config.port, hostname: "0.0.0.0" }, (info) => {
  console.log(`[HTTP] TempMail listening on http://0.0.0.0:${info.port}`);
});

if (config.enableSmtp) {
  startSmtpServer(db, config);
}

// Hourly cleanup of expired emails
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;
setInterval(() => {
  const deleted = deleteExpiredEmails(db);
  if (deleted > 0) {
    console.log(`[Cleanup] Deleted ${deleted} expired emails`);
  }
}, CLEANUP_INTERVAL_MS);
