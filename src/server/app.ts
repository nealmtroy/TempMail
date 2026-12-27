import fs from "node:fs";
import path from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getCookie, setCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import {
  createSessionToken,
  parseAndValidateEmail,
  verifyPrivateApiKey,
  verifySessionToken,
} from "./auth";
import type { AppConfig } from "./config";
import {
  clearInbox,
  deleteEmailById,
  getEmailById,
  listEmailsByRecipient,
} from "./db";
import { ensureDomainAllowed, listAvailableDomains } from "./domains";
import { saveInboundEmail, type InboundPayload } from "./inbound";
import { MAX_EMAIL_BYTES } from "./smtp";

const BFF_COOKIE_NAME = "tm_session";
const SESSION_TTL_SECONDS = 900;
const UUID_REGEX = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

function registerEmailRoutes(
  router: Hono,
  db: DatabaseSync,
  config: AppConfig
) {
  router.get("/domains", (c) => {
    const domains = listAvailableDomains(db, config);
    return c.json({ domains });
  });

  router.get("/emails/:address", async (c) => {
    const parsed = parseAndValidateEmail(c.req.param("address"), []);
    if (!parsed.valid) {
      return c.json({ error: parsed.error }, 400);
    }
    if (!(await ensureDomainAllowed(db, parsed.domain, config))) {
      return c.json(
        { error: `MX domain "${parsed.domain}" belum mengarah ke ${config.mxHost}` },
        400
      );
    }

    const emails = listEmailsByRecipient(db, parsed.email);
    return c.json({ address: parsed.email, emails });
  });

  router.get("/emails/:address/:id", async (c) => {
    const parsed = parseAndValidateEmail(c.req.param("address"), []);
    if (!parsed.valid) {
      return c.json({ error: parsed.error }, 400);
    }
    if (!(await ensureDomainAllowed(db, parsed.domain, config))) {
      return c.json({ error: `Domain "${parsed.domain}" is not enabled` }, 400);
    }

    const email = getEmailById(db, parsed.email, c.req.param("id"));
    if (!email) {
      return c.json({ error: "Email not found" }, 404);
    }
    return c.json({ email });
  });

  router.delete("/emails/:address/:id", async (c) => {
    const parsed = parseAndValidateEmail(c.req.param("address"), []);
    if (!parsed.valid) {
      return c.json({ error: parsed.error }, 400);
    }
    if (!(await ensureDomainAllowed(db, parsed.domain, config))) {
      return c.json({ error: `Domain "${parsed.domain}" is not enabled` }, 400);
    }

    const deleted = deleteEmailById(db, parsed.email, c.req.param("id"));
    if (!deleted) {
      return c.json({ error: "Email not found" }, 404);
    }
    return c.json({ deleted: true });
  });

  router.delete("/emails/:address", async (c) => {
    const parsed = parseAndValidateEmail(c.req.param("address"), []);
    if (!parsed.valid) {
      return c.json({ error: parsed.error }, 400);
    }
    if (!(await ensureDomainAllowed(db, parsed.domain, config))) {
      return c.json({ error: `Domain "${parsed.domain}" is not enabled` }, 400);
    }

    const deletedCount = clearInbox(db, parsed.email);
    return c.json({ deleted: deletedCount });
  });
}

export function createApp(db: DatabaseSync, config: AppConfig) {
  const app = new Hono();

  app.use(
    "*",
    secureHeaders({
      // The email preview iframe (srcDoc) inherits this policy, so images, styles
      // and fonts of HTML emails must stay allowed. Scripts are only our own.
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https:"],
        fontSrc: ["'self'", "https:", "data:"],
        imgSrc: ["'self'", "https:", "http:", "data:"],
        mediaSrc: ["https:"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
      xFrameOptions: "DENY",
      strictTransportSecurity: "max-age=31536000",
    })
  );

  // Private API: strictly requires Authorization: Bearer <PRIVATE_API_KEY>
  const privateApi = new Hono();
  privateApi.use("*", async (c, next) => {
    const authorized = verifyPrivateApiKey(
      c.req.header("Authorization"),
      config.privateApiKey
    );
    if (!authorized) {
      return c.json({ error: "Unauthorized" }, 401);
    }
    await next();
  });
  registerEmailRoutes(privateApi, db, config);

  privateApi.post("/inbound", async (c) => {
    const body = (await c.req.json().catch(() => null)) as InboundPayload | null;
    if (!body?.to) {
      return c.json({ error: "Missing recipient 'to' field" }, 400);
    }
    try {
      const result = await saveInboundEmail(db, config, body);
      return c.json({ ok: true, ...result }, 201);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Invalid inbound email" },
        400
      );
    }
  });
  app.route("/api/v1", privateApi);

  // Raw mail from the Cloudflare Email Worker (worker/email-worker.js).
  // 400 and 413 make the Worker reject the mail for good; any other error makes
  // the sender retry later, so temporary problems must never end up as 400.
  if (config.cfInboundSecret) {
    app.post(
      "/inbound/cloudflare",
      async (c, next) => {
        const authorized = verifyPrivateApiKey(
          c.req.header("Authorization"),
          config.cfInboundSecret
        );
        if (!authorized) {
          return c.json({ error: "Unauthorized" }, 401);
        }
        await next();
      },
      bodyLimit({
        maxSize: MAX_EMAIL_BYTES,
        onError: (c) => c.json({ error: "Message too large" }, 413),
      }),
      async (c) => {
        const deliveryId = c.req.header("X-Delivery-Id") ?? "";
        const receivedAtMs = Number(c.req.header("X-Received-At"));
        if (!UUID_REGEX.test(deliveryId) || !(receivedAtMs > 0)) {
          return c.json({ error: "Missing delivery headers" }, 500);
        }

        let to: string;
        let from: string;
        try {
          to = decodeURIComponent(c.req.header("X-Envelope-To") ?? "");
          from = decodeURIComponent(c.req.header("X-Envelope-From") ?? "");
          const parsed = parseAndValidateEmail(to, []);
          if (
            !parsed.valid ||
            !(await ensureDomainAllowed(db, parsed.domain, config))
          ) {
            return c.json({ error: "Recipient not accepted" }, 400);
          }
        } catch (err) {
          if (err instanceof URIError) {
            return c.json({ error: "Recipient not accepted" }, 400);
          }
          throw err;
        }

        const raw = new Uint8Array(await c.req.arrayBuffer());
        if (raw.length === 0) {
          return c.json({ error: "Empty message" }, 500);
        }
        await saveInboundEmail(
          db,
          config,
          { to, from, raw },
          { deliveryId, arrival: { path: "cloudflare", receivedAtMs } }
        );
        return c.json({ ok: true }, 201);
      }
    );
  }

  // Public BFF: issues short-lived HttpOnly HMAC session cookie for the web UI
  const bff = new Hono();

  bff.post("/session", async (c) => {
    if (!config.bffSessionSecret) {
      return c.json({ error: "Server session secret not configured" }, 500);
    }
    const token = await createSessionToken(
      config.bffSessionSecret,
      SESSION_TTL_SECONDS
    );
    const proto =
      c.req.header("x-forwarded-proto") || new URL(c.req.url).protocol;
    const isHttps = proto === "https" || proto === "https:";
    setCookie(c, BFF_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "Lax",
      path: "/bff",
      maxAge: SESSION_TTL_SECONDS,
    });
    return c.json({ ok: true, expiresIn: SESSION_TTL_SECONDS });
  });

  bff.get("/domains", (c) => {
    const domains = listAvailableDomains(db, config);
    return c.json({ domains, mxHost: config.mxHost });
  });

  bff.post("/domains/verify", async (c) => {
    const body = (await c.req.json().catch(() => ({}))) as { domain?: string };
    const domain = (body.domain || "").trim().toLowerCase();
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) {
      return c.json({ error: "Format domain tidak valid" }, 400);
    }
    const allowed = await ensureDomainAllowed(db, domain, config);
    if (!allowed) {
      return c.json(
        { error: `MX record untuk ${domain} belum mengarah ke ${config.mxHost}.` },
        400
      );
    }
    const domains = listAvailableDomains(db, config);
    return c.json({ ok: true, domain, domains });
  });

  const bffProtected = new Hono();
  bffProtected.use("*", async (c, next) => {
    const token = getCookie(c, BFF_COOKIE_NAME);
    const valid = await verifySessionToken(token, config.bffSessionSecret);
    if (!valid) {
      return c.json({ error: "Invalid or expired session" }, 401);
    }
    await next();
  });
  registerEmailRoutes(bffProtected, db, config);
  bff.route("/", bffProtected);

  app.route("/bff", bff);

  // Serve Vite static assets & SPA fallback for /email@domain.com and /add-domain
  app.use("/*", serveStatic({ root: "./dist/client" }));
  app.get("*", (c) => {
    const indexPath = path.resolve(process.cwd(), "dist/client/index.html");
    if (fs.existsSync(indexPath)) {
      return c.html(fs.readFileSync(indexPath, "utf8"));
    }
    return c.text("Frontend not built yet. Run `npm run build`.", 404);
  });

  return app;
}
