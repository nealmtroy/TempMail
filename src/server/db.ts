import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { EmailRecord, EmailSummary } from "./types";

export function initDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ":memory:") {
    fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS emails (
      id TEXT PRIMARY KEY,
      recipient TEXT NOT NULL,
      domain TEXT NOT NULL,
      sender_address TEXT NOT NULL,
      sender_name TEXT NOT NULL DEFAULT '',
      subject TEXT NOT NULL DEFAULT '(No Subject)',
      text_body TEXT NOT NULL DEFAULT '',
      html_body TEXT NOT NULL DEFAULT '',
      snippet TEXT NOT NULL DEFAULT '',
      received_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_emails_recipient_received
      ON emails (recipient, received_at DESC);
    CREATE INDEX IF NOT EXISTS idx_emails_expires
      ON emails (expires_at);
    CREATE TABLE IF NOT EXISTS domains (
      domain TEXT PRIMARY KEY,
      source TEXT NOT NULL DEFAULT 'env',
      verified_at INTEGER NOT NULL
    );
  `);
  return db;
}

export function insertEmail(db: DatabaseSync, email: EmailRecord): void {
  db.prepare(
    `INSERT INTO emails (
      id, recipient, domain, sender_address, sender_name,
      subject, text_body, html_body, snippet, received_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    email.id,
    email.recipient,
    email.domain,
    email.sender_address,
    email.sender_name,
    email.subject,
    email.text_body,
    email.html_body,
    email.snippet,
    email.received_at,
    email.expires_at
  );
}

export function hasEmailId(db: DatabaseSync, id: string): boolean {
  return Boolean(db.prepare(`SELECT 1 FROM emails WHERE id = ?`).get(id));
}

export function listEmailsByRecipient(
  db: DatabaseSync,
  recipient: string,
  nowEpoch = Math.floor(Date.now() / 1000),
  limit = 50
): EmailSummary[] {
  return db
    .prepare(
      `SELECT id, recipient, domain, sender_address, sender_name,
              subject, snippet, received_at, expires_at
       FROM emails
       WHERE recipient = ? AND expires_at > ?
       ORDER BY received_at DESC
       LIMIT ?`
    )
    .all(recipient, nowEpoch, limit) as unknown as EmailSummary[];
}

export function getEmailById(
  db: DatabaseSync,
  recipient: string,
  id: string,
  nowEpoch = Math.floor(Date.now() / 1000)
): EmailRecord | null {
  const row = db
    .prepare(
      `SELECT id, recipient, domain, sender_address, sender_name,
              subject, text_body, html_body, snippet, received_at, expires_at
       FROM emails
       WHERE id = ? AND recipient = ? AND expires_at > ?`
    )
    .get(id, recipient, nowEpoch) as EmailRecord | undefined;
  return row ?? null;
}

export function deleteEmailById(
  db: DatabaseSync,
  recipient: string,
  id: string
): boolean {
  const result = db
    .prepare(`DELETE FROM emails WHERE id = ? AND recipient = ?`)
    .run(id, recipient);
  return Number(result.changes) > 0;
}

export function clearInbox(db: DatabaseSync, recipient: string): number {
  const result = db
    .prepare(`DELETE FROM emails WHERE recipient = ?`)
    .run(recipient);
  return Number(result.changes);
}

export function deleteExpiredEmails(
  db: DatabaseSync,
  nowEpoch = Math.floor(Date.now() / 1000)
): number {
  const result = db
    .prepare(`DELETE FROM emails WHERE expires_at <= ?`)
    .run(nowEpoch);
  return Number(result.changes);
}

export function upsertDomain(
  db: DatabaseSync,
  domain: string,
  source: "env" | "mx_doh" | "email_inbound",
  nowEpoch = Math.floor(Date.now() / 1000)
): void {
  db.prepare(
    `INSERT INTO domains (domain, source, verified_at)
     VALUES (?, ?, ?)
     ON CONFLICT(domain) DO UPDATE SET
       source = excluded.source,
       verified_at = excluded.verified_at`
  ).run(domain.toLowerCase(), source, nowEpoch);
}

export function listDomainsFromDb(db: DatabaseSync): string[] {
  const rows = db
    .prepare(`SELECT domain FROM domains ORDER BY domain ASC`)
    .all() as Array<{ domain: string }>;
  return rows.map((r) => r.domain);
}

export function hasDomainInDb(db: DatabaseSync, domain: string): boolean {
  const row = db
    .prepare(`SELECT domain FROM domains WHERE domain = ?`)
    .get(domain.toLowerCase()) as { domain: string } | undefined;
  return Boolean(row);
}
