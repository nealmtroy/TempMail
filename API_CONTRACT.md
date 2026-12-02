# TempMail Private API Contract

This document describes how AI agents, bots, and backend services interact with **TempMail** via the **Private API**.

> [!IMPORTANT]
> **Security Rule**: Never expose `PRIVATE_API_KEY` in client-side browser code, public repositories, or chat logs. Always pass it via server-side environment variables.

---

## Base URL & Authentication

- **Base URL**: `https://emailkita.my.id/api/v1`
- **Authentication**: Required on **every** `/api/v1/*` endpoint via HTTP header:
  ```http
  Authorization: Bearer <PRIVATE_API_KEY>
  ```
- **Recommended Header**: Include a descriptive `User-Agent` header (e.g. `User-Agent: MyAgent/1.0`) to avoid Cloudflare WAF blocks on default HTTP client user-agents.
- **Content-Type**: `application/json` (for request & response bodies).
- **Retention**: Emails are automatically purged after **7 days** (`168` hours).

### Common Error Responses

| Status | Body | Meaning |
| :--- | :--- | :--- |
| `400` | `{"error": "..."}` | Invalid email format, missing required field, or domain MX does not match configured MX host |
| `401` | `{"error": "Unauthorized"}` | Missing or invalid `Authorization: Bearer <PRIVATE_API_KEY>` |
| `404` | `{"error": "Email not found"}` | Email ID does not exist, belongs to another recipient, or has expired |

---

## Data Models

### `EmailSummary`
Returned in inbox listing responses (excludes full bodies for lightweight polling).

```json
{
  "id": "f9cfc160-6baf-481f-bf7b-8dd5c06ce50d",
  "recipient": "andi-pratama4821@emailkita.my.id",
  "domain": "emailkita.my.id",
  "sender_address": "no-reply@service.com",
  "sender_name": "Service Auth",
  "subject": "Your verification code is 948201",
  "snippet": "Hello! Use code 948201 to verify your account.",
  "received_at": 1764651515,
  "expires_at": 1765256315
}
```

### `EmailRecord`
Returned in single-email detail responses (extends `EmailSummary`).

```json
{
  "id": "f9cfc160-6baf-481f-bf7b-8dd5c06ce50d",
  "recipient": "andi-pratama4821@emailkita.my.id",
  "domain": "emailkita.my.id",
  "sender_address": "no-reply@service.com",
  "sender_name": "Service Auth",
  "subject": "Your verification code is 948201",
  "snippet": "Hello! Use code 948201 to verify your account.",
  "text_body": "Hello! Use code 948201 to verify your account.",
  "html_body": "<p>Hello! Use code <b>948201</b> to verify your account.</p>",
  "received_at": 1764651515,
  "expires_at": 1765256315
}
```

*All timestamps (`received_at`, `expires_at`) are Unix epoch seconds (UTC).*

---

## Endpoints

### 1. List Available Domains
Returns all configured and auto-discovered domains ready to receive email.

- **Request**: `GET /api/v1/domains`
- **Response (`200 OK`)**:
  ```json
  {
    "domains": [
      "emailkita.my.id",
      "mail-bersama.my.id",
      "moneymatter.web.id"
    ]
  }
  ```

---

### 2. List Inbox Messages
Returns up to **50** non-expired emails for a recipient address, sorted newest first (`received_at DESC`).

> [!NOTE]
> No inbox creation step is needed. Any valid `<username>@<allowed-domain>` address is immediately active (catch-all). Always URL-encode `:address` (e.g. `user%40emailkita.my.id`).

- **Request**: `GET /api/v1/emails/:address`
- **Response (`200 OK`)**:
  ```json
  {
    "address": "user@emailkita.my.id",
    "emails": [ /* EmailSummary[] */ ]
  }
  ```

---

### 3. Get Single Email Detail
Fetches the full email including `text_body` and `html_body`.

- **Request**: `GET /api/v1/emails/:address/:id`
- **Response (`200 OK`)**:
  ```json
  {
    "email": { /* EmailRecord */ }
  }
  ```

---

### 4. Delete a Single Email
Permanently deletes one email from an inbox.

- **Request**: `DELETE /api/v1/emails/:address/:id`
- **Response (`200 OK`)**:
  ```json
  {
    "deleted": true
  }
  ```

---

### 5. Clear Entire Inbox
Permanently deletes all emails for a recipient address.

- **Request**: `DELETE /api/v1/emails/:address`
- **Response (`200 OK`)**:
  ```json
  {
    "deleted": 3
  }
  ```

---

### 6. Ingest / Inject Inbound Email
Programmatically inserts an email into the database (accepts structured fields and/or raw RFC822 MIME string in `raw`). Automatically registers the recipient domain if not yet in the `domains` table.

- **Request**: `POST /api/v1/inbound`
- **Body**:
  ```json
  {
    "to": "user@emailkita.my.id",
    "from": "sender@example.com",
    "fromName": "Sender Name",
    "subject": "Test Subject",
    "text": "Plain text body",
    "html": "<p>HTML body</p>"
  }
  ```
  *(Alternatively, pass `"to"` + `"raw"` containing a raw RFC822 MIME email string; the server parses headers, `text_body`, and `html_body` automatically.)*
- **Response (`201 Created`)**:
  ```json
  {
    "ok": true,
    "id": "f9cfc160-6baf-481f-bf7b-8dd5c06ce50d",
    "recipient": "user@emailkita.my.id"
  }
  ```

---

## Recommended AI Agent Workflow

1. **Get Domains**: Call `GET /api/v1/domains` and choose one domain (e.g. `emailkita.my.id`).
2. **Generate Address**: Create any random username, e.g. `alex_parker4821@emailkita.my.id` (no pre-registration needed).
   - Human-viewable inbox link: `https://emailkita.my.id/alex_parker4821@emailkita.my.id`
3. **Trigger External Email**: Submit the generated address to the target signup/OTP flow.
4. **Poll Inbox**: Poll `GET /api/v1/emails/alex_parker4821%40emailkita.my.id` every **3–5 seconds** (timeout e.g. 60 seconds) until a matching message appears.
5. **Read Body**: Call `GET /api/v1/emails/alex_parker4821%40emailkita.my.id/<id>` and extract the OTP code or verification link from `text_body` (or `html_body`).
6. **Cleanup (Optional)**: Call `DELETE /api/v1/emails/alex_parker4821%40emailkita.my.id/<id>` once finished.

---

## Code Examples

### cURL
```bash
export TEMPMAIL_BASE="https://emailkita.my.id/api/v1"
export PRIVATE_API_KEY="your-private-api-key"

# 1. List domains
curl -s "$TEMPMAIL_BASE/domains" \
  -H "Authorization: Bearer $PRIVATE_API_KEY" \
  -H "User-Agent: TempMailAgent/1.0"

# 2. Check inbox
curl -s "$TEMPMAIL_BASE/emails/test%40emailkita.my.id" \
  -H "Authorization: Bearer $PRIVATE_API_KEY" \
  -H "User-Agent: TempMailAgent/1.0"

# 3. Read email detail
curl -s "$TEMPMAIL_BASE/emails/test%40emailkita.my.id/<EMAIL_ID>" \
  -H "Authorization: Bearer $PRIVATE_API_KEY" \
  -H "User-Agent: TempMailAgent/1.0"
```

### TypeScript / Node.js
```ts
const BASE = "https://emailkita.my.id/api/v1";
const HEADERS = {
  Authorization: `Bearer ${process.env.PRIVATE_API_KEY}`,
  "User-Agent": "TempMailAgent/1.0",
};

async function waitForEmail(address: string, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  const encoded = encodeURIComponent(address);

  while (Date.now() < deadline) {
    const res = await fetch(`${BASE}/emails/${encoded}`, { headers: HEADERS });
    const { emails } = (await res.json()) as { emails: Array<{ id: string }> };
    if (emails.length > 0) {
      const detailRes = await fetch(`${BASE}/emails/${encoded}/${emails[0].id}`, {
        headers: HEADERS,
      });
      const { email } = await detailRes.json();
      return email;
    }
    await new Promise((r) => setTimeout(r, 3000));
  }
  throw new Error(`Timed out waiting for email to ${address}`);
}
```

### Python
```python
import os
import time
import urllib.parse
import requests

BASE = "https://emailkita.my.id/api/v1"
HEADERS = {
    "Authorization": f"Bearer {os.environ['PRIVATE_API_KEY']}",
    "User-Agent": "TempMailAgent/1.0",
}

def wait_for_email(address: str, timeout_sec: int = 60):
    encoded = urllib.parse.quote(address, safe="")
    deadline = time.time() + timeout_sec

    while time.time() < deadline:
        res = requests.get(f"{BASE}/emails/{encoded}", headers=HEADERS, timeout=15)
        res.raise_for_status()
        emails = res.json().get("emails", [])
        if emails:
            email_id = emails[0]["id"]
            detail = requests.get(
                f"{BASE}/emails/{encoded}/{email_id}",
                headers=HEADERS,
                timeout=15,
            )
            detail.raise_for_status()
            return detail.json()["email"]
        time.sleep(3)
    raise TimeoutError(f"No email received for {address}")
```
