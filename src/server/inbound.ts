import type { DatabaseSync } from "node:sqlite";
import PostalMime from "postal-mime";
import { parseAndValidateEmail } from "./auth";
import type { AppConfig } from "./config";
import { insertEmail } from "./db";
import { ensureDomainAllowed } from "./domains";

export function buildSnippet(text: string, html: string): string {
  const source =
    text.trim() ||
    html
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<\/?(p|div|br|li|tr|h[1-6])\b[^>]*>/gi, " ")
      .replace(/<[^>]+>/g, "");
  const normalized = source.replace(/\s+/g, " ").trim();
  if (normalized.length <= 140) return normalized;
  return `${normalized.slice(0, 137)}...`;
}

export interface InboundPayload {
  to: string;
  from?: string;
  fromName?: string;
  subject?: string;
  text?: string;
  html?: string;
  raw?: string;
}

export async function saveInboundEmail(
  db: DatabaseSync,
  config: AppConfig,
  payload: InboundPayload,
  options?: { allowAnyDomain?: boolean }
): Promise<{ id: string; recipient: string }> {
  const validation = parseAndValidateEmail(payload.to, []);
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  if (!options?.allowAnyDomain) {
    const allowed = await ensureDomainAllowed(db, validation.domain, config);
    if (!allowed) {
      throw new Error(
        `Domain "${validation.domain}" is not allowed (MX does not match ${config.mxHost})`
      );
    }
  }

  let senderAddress = payload.from || "unknown@unknown";
  let senderName = payload.fromName || "";
  let subject = payload.subject?.trim() || "(No Subject)";
  let textBody = payload.text || "";
  let htmlBody = payload.html || "";

  if (payload.raw) {
    const parsed = await PostalMime.parse(payload.raw);
    senderAddress = parsed.from?.address || senderAddress;
    senderName = parsed.from?.name || senderName;
    subject = parsed.subject?.trim() || subject;
    textBody = parsed.text || textBody;
    htmlBody = parsed.html || htmlBody;
  }

  const nowEpoch = Math.floor(Date.now() / 1000);
  const expiresAt = nowEpoch + config.retentionHours * 3600;
  const id = crypto.randomUUID();

  insertEmail(db, {
    id,
    recipient: validation.email,
    domain: validation.domain,
    sender_address: senderAddress,
    sender_name: senderName,
    subject,
    text_body: textBody,
    html_body: htmlBody,
    snippet: buildSnippet(textBody, htmlBody),
    received_at: nowEpoch,
    expires_at: expiresAt,
  });

  return { id, recipient: validation.email };
}
