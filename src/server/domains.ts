import dns from "node:dns/promises";
import type { DatabaseSync } from "node:sqlite";
import type { AppConfig } from "./config";
import { hasDomainInDb, listDomainsFromDb, upsertDomain } from "./db";

export function matchesMxSuffixes(
  mxHosts: string[],
  suffixes: string[]
): boolean {
  return mxHosts.some((host) => {
    const cleanHost = host.replace(/\.+$/, "").toLowerCase();
    return suffixes.some((suffix) => {
      const cleanSuffix = suffix.toLowerCase();
      if (cleanSuffix.startsWith(".")) {
        return (
          cleanHost === cleanSuffix.slice(1) || cleanHost.endsWith(cleanSuffix)
        );
      }
      return cleanHost === cleanSuffix || cleanHost.endsWith(`.${cleanSuffix}`);
    });
  });
}

export async function verifyDomainMx(
  domain: string,
  suffixes: string[]
): Promise<{ valid: boolean; mxHosts: string[] }> {
  try {
    const records = await dns.resolveMx(domain);
    const mxHosts = records.map((r) => r.exchange.replace(/\.+$/, "").toLowerCase());
    return {
      valid: matchesMxSuffixes(mxHosts, suffixes),
      mxHosts,
    };
  } catch {
    return { valid: false, mxHosts: [] };
  }
}

export async function ensureDomainAllowed(
  db: DatabaseSync,
  domain: string,
  config: AppConfig
): Promise<boolean> {
  const normalized = domain.trim().toLowerCase();
  if (config.allowedDomains.includes(normalized)) {
    return true;
  }

  if (hasDomainInDb(db, normalized)) {
    return true;
  }

  if (!config.autoDiscoverMx) {
    return false;
  }

  const { valid } = await verifyDomainMx(normalized, config.mxTargetSuffixes);
  if (valid) {
    upsertDomain(db, normalized, "mx_doh");
    return true;
  }

  return false;
}

export function listAvailableDomains(
  db: DatabaseSync,
  config: AppConfig
): string[] {
  const dbDomains = listDomainsFromDb(db);
  return Array.from(new Set([...config.allowedDomains, ...dbDomains])).sort();
}
