// SPDX-License-Identifier: EUPL-1.2
// The manual server (needforheat-manual-server) fetches the manuals from git at start-up. "Nu bijwerken" asks it to
// fetch them again, so a merged change in needforheat-manuals reaches the app without a restart. nginx checks the
// admin token with the API first and passes the request to the manual server's internal admin port
// (deploy/nginx.conf.template, MANUALS_UPSTREAM).

export type ManualsStatus = {
  source: string;
  branch?: string;
  commit?: string;
  loaded_at: string; // RFC 3339
};

export class ManualsError extends Error {}

function headers(token: string | null): HeadersInit {
  return { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function failure(response: Response): Promise<ManualsError> {
  let detail = "";
  try {
    detail = String(((await response.json()) as { error?: unknown }).error ?? "");
  } catch {
    // not JSON (nginx error page)
  }
  if (response.status === 401 || response.status === 403) return new ManualsError("De server accepteert dit beheertoken niet. Log opnieuw in.");
  if (response.status === 404 || response.status === 405)
    return new ManualsError("Deze Cockpit of handleidingenserver kent bijwerken nog niet (nieuwer image nodig, NFH_ADMIN_ADDR).");
  if (response.status === 502 && detail) return new ManualsError(`Ophalen mislukt: ${detail}. De vorige versie blijft staan.`);
  if (response.status === 502 || response.status === 503 || response.status === 504)
    return new ManualsError("De handleidingenserver is niet bereikbaar (MANUALS_UPSTREAM, NFH_ADMIN_ADDR).");
  return new ManualsError(`Handleidingen: HTTP ${response.status}${detail ? `, ${detail}` : ""}.`);
}

export async function loadManualsStatus(token: string | null): Promise<ManualsStatus> {
  const response = await fetch("/manuals-admin/status", { headers: headers(token), cache: "no-store" });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as ManualsStatus;
}

/** Fetch the manuals again; resolves with the new status. Takes up to a few minutes (the repositories are cloned). */
export async function reloadManuals(token: string | null): Promise<ManualsStatus> {
  const response = await fetch("/manuals-admin/reload", { method: "POST", headers: headers(token) });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as ManualsStatus;
}

/** "prd" or "standaardbranch", then the short commit. */
export function describeVersion(s: ManualsStatus): string {
  const commit = s.commit ? s.commit.slice(0, 7) : "";
  const branch = s.branch || (commit ? "standaardbranch" : "");
  return [branch, commit].filter(Boolean).join(" @ ") || "lokale map";
}
