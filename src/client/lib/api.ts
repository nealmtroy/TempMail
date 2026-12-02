export interface EmailSummary {
  id: string;
  recipient: string;
  domain: string;
  sender_address: string;
  sender_name: string;
  subject: string;
  snippet: string;
  received_at: number;
  expires_at: number;
}

export interface EmailDetail extends EmailSummary {
  text_body: string;
  html_body: string;
}

let sessionPromise: Promise<void> | null = null;

export async function ensureBffSession(): Promise<void> {
  if (!sessionPromise) {
    sessionPromise = fetch("/bff/session", {
      method: "POST",
      credentials: "same-origin",
    })
      .then((res) => {
        if (!res.ok) throw new Error("Failed to initialize session");
      })
      .finally(() => {
        sessionPromise = null;
      });
  }
  return sessionPromise;
}

async function bffFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res = await fetch(path, {
    ...init,
    credentials: "same-origin",
  });

  if (res.status === 401) {
    await ensureBffSession();
    res = await fetch(path, {
      ...init,
      credentials: "same-origin",
    });
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error || `Request failed (${res.status})`);
  }

  return res.json() as Promise<T>;
}

export async function fetchDomains(): Promise<{
  domains: string[];
  mxHost: string;
}> {
  return bffFetch<{ domains: string[]; mxHost: string }>("/bff/domains");
}

export async function verifyAndAddDomain(
  domain: string
): Promise<{ domain: string; domains: string[] }> {
  return bffFetch<{ ok: boolean; domain: string; domains: string[] }>(
    "/bff/domains/verify",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ domain }),
    }
  );
}

export async function fetchInbox(address: string): Promise<EmailSummary[]> {
  const data = await bffFetch<{ emails: EmailSummary[] }>(
    `/bff/emails/${encodeURIComponent(address)}`
  );
  return data.emails;
}

export async function fetchEmailDetail(
  address: string,
  id: string
): Promise<EmailDetail> {
  const data = await bffFetch<{ email: EmailDetail }>(
    `/bff/emails/${encodeURIComponent(address)}/${encodeURIComponent(id)}`
  );
  return data.email;
}

export async function deleteEmail(address: string, id: string): Promise<void> {
  await bffFetch<{ deleted: boolean }>(
    `/bff/emails/${encodeURIComponent(address)}/${encodeURIComponent(id)}`,
    { method: "DELETE" }
  );
}

export async function clearInbox(address: string): Promise<void> {
  await bffFetch<{ deleted: number }>(
    `/bff/emails/${encodeURIComponent(address)}`,
    { method: "DELETE" }
  );
}
