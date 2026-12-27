// Cloudflare Email Worker: hands every message for a domain to emailkita.
//
// Settings on the Worker:
//   INGEST_URL     (variable) https://emailkita.my.id/inbound/cloudflare
//   INGEST_SECRET  (secret)   same value as CF_INBOUND_SECRET in the server's .env
//
// Nothing is dropped silently: when emailkita cannot take the message, the
// error is thrown, Cloudflare answers with a temporary 4xx and the sending
// server retries later, the same as when our own SMTP server is down.

const MAX_EMAIL_BYTES = 10 * 1024 * 1024; // keep equal to src/server/smtp.ts
const ATTEMPTS = 2;
const TIMEOUT_MS = 10_000;

export default {
  async email(message, env) {
    const receivedAt = Date.now();
    if (message.rawSize > MAX_EMAIL_BYTES) {
      message.setReject("Message too large");
      return;
    }

    const raw = await new Response(message.raw).arrayBuffer();
    const request = {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.INGEST_SECRET}`,
        "Content-Type": "message/rfc822",
        "X-Envelope-To": encodeURIComponent(message.to),
        "X-Envelope-From": encodeURIComponent(message.from),
        "X-Received-At": String(receivedAt),
        // Same id on every attempt, so a retry cannot store the mail twice
        "X-Delivery-Id": crypto.randomUUID(),
      },
      body: raw,
    };

    let failure = "";
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      let status;
      try {
        const response = await fetch(env.INGEST_URL, {
          ...request,
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        await response.body?.cancel();
        if (response.ok) return;
        status = response.status;
      } catch (err) {
        failure = err instanceof Error ? err.name : "network error";
        continue;
      }
      if (status === 400 || status === 413) {
        message.setReject(
          status === 413 ? "Message too large" : "Recipient not accepted"
        );
        return;
      }
      failure = `HTTP ${status}`;
    }
    throw new Error(`emailkita did not accept the message: ${failure}`);
  },
};
