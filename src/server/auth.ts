const EMAIL_REGEX = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/;

export function getAllowedDomains(rawDomains: string | undefined): string[] {
  if (!rawDomains) return [];
  return rawDomains
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
}

export type EmailValidationResult =
  | { valid: true; email: string; local: string; domain: string }
  | { valid: false; error: string };

export function parseAndValidateEmail(
  rawAddress: string,
  allowedDomains: string[]
): EmailValidationResult {
  const email = decodeURIComponent(rawAddress).trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return { valid: false, error: "Invalid email address format" };
  }
  const atIndex = email.indexOf("@");
  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);

  if (allowedDomains.length > 0 && !allowedDomains.includes(domain)) {
    return {
      valid: false,
      error: `Domain "${domain}" is not in allowed domains`,
    };
  }

  return { valid: true, email, local, domain };
}

export function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const bufA = encoder.encode(a);
  const bufB = encoder.encode(b);
  if (bufA.length !== bufB.length) return false;
  let diff = 0;
  for (let i = 0; i < bufA.length; i++) {
    diff |= bufA[i] ^ bufB[i];
  }
  return diff === 0;
}

export function verifyPrivateApiKey(
  authHeader: string | undefined,
  expectedKey: string | undefined
): boolean {
  if (!authHeader || !expectedKey) return false;
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;
  const token = authHeader.slice(prefix.length).trim();
  return constantTimeEqual(token, expectedKey);
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = str.replace(/-/g, "+").replace(/_/g, "/");
    const padLength = (4 - (padded.length % 4)) % 4;
    const binary = atob(padded + "=".repeat(padLength));
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

export async function createSessionToken(
  secret: string,
  ttlSeconds = 900,
  nowEpoch = Math.floor(Date.now() / 1000)
): Promise<string> {
  const expiresAt = String(nowEpoch + ttlSeconds);
  const key = await importHmacKey(secret);
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(expiresAt)
  );
  return `${expiresAt}.${toBase64Url(new Uint8Array(signature))}`;
}

export async function verifySessionToken(
  token: string | undefined,
  secret: string | undefined,
  nowEpoch = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  if (!token || !secret) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [expiresStr, sigStr] = parts;
  const expiresAt = Number(expiresStr);
  if (!Number.isFinite(expiresAt) || expiresAt <= nowEpoch) {
    return false;
  }
  const sigBytes = fromBase64Url(sigStr);
  if (!sigBytes) return false;

  const key = await importHmacKey(secret);
  return crypto.subtle.verify(
    "HMAC",
    key,
    sigBytes,
    new TextEncoder().encode(expiresStr)
  );
}
