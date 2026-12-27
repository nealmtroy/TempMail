import fs from "node:fs";
import path from "node:path";

export interface AppConfig {
  port: number;
  smtpPort: number;
  enableSmtp: boolean;
  dbPath: string;
  privateApiKey: string;
  bffSessionSecret: string;
  /** Shared with the Cloudflare Email Worker; the endpoint is off when empty */
  cfInboundSecret?: string;
  allowedDomains: string[];
  mxHost: string;
  mxTargetSuffixes: string[];
  autoDiscoverMx: boolean;
  retentionHours: number;
  smtpTlsCertPath?: string;
  smtpTlsKeyPath?: string;
}

function loadDotEnv(): void {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

export function loadConfig(): AppConfig {
  loadDotEnv();
  const allowedDomains = (process.env.ALLOWED_DOMAINS || "example.com,tempmail.local")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  const mxHost = (process.env.MX_HOST || "mx.domainkamu.com").trim().toLowerCase();
  const mxTargetSuffixes = (process.env.MX_TARGET_SUFFIXES || mxHost)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  return {
    port: Number(process.env.PORT || 3000) || 3000,
    smtpPort: Number(process.env.SMTP_PORT || 25) || 25,
    enableSmtp: process.env.ENABLE_SMTP !== "false",
    dbPath: process.env.DB_PATH || "./data/tempmail.db",
    privateApiKey: process.env.PRIVATE_API_KEY || "",
    bffSessionSecret: process.env.BFF_SESSION_SECRET || "",
    cfInboundSecret: process.env.CF_INBOUND_SECRET || undefined,
    allowedDomains,
    mxHost,
    mxTargetSuffixes: mxTargetSuffixes.length > 0 ? mxTargetSuffixes : [mxHost],
    autoDiscoverMx: process.env.AUTO_DISCOVER_MX !== "false",
    retentionHours: Math.max(1, Number(process.env.RETENTION_HOURS || 168) || 168),
    smtpTlsCertPath: process.env.SMTP_TLS_CERT || undefined,
    smtpTlsKeyPath: process.env.SMTP_TLS_KEY || undefined,
  };
}
