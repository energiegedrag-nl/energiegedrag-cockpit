// SPDX-License-Identifier: EUPL-1.2
import { t } from "./preferences";
import type {
  CampaignMail,
  CampaignStatus,
  CampaignUpdate,
  Campaign,
  FlashReport,
  InventoryChange,
  InventoryDevice,
  Invitation,
  NewCampaign,
  Overview,
} from "./types";

// The Cockpit talks to needforheat-server-api through `/api` on its own origin (nginx or the Vite dev server proxies it).
const BASE = "/api";

// The local vault with participant data runs on its own origin (docs/kluis.md), so this page cannot reach its storage.
// Where it lives comes from /config.json (filled in by nginx from KLUIS_URL, or by the mock server); without it the
// address is derived: cockpit.example.nl -> kluis.example.nl. null: no link.
// Cockpit and vault each have their own named tab. A link between them activates that tab when it is already open,
// instead of loading it again: reloading the vault restarts Python and locks it.
export const COCKPIT_TAB = "energiegedrag-cockpit";
export const KLUIS_TAB = "energiegedrag-kluis";

export function openTab(event: { preventDefault(): void }, url: string, name: string): void {
  const w = window.open("", name);
  if (!w) return; // blocked: the link opens normally
  event.preventDefault();
  let fresh = false;
  try {
    fresh = w.location.href === "about:blank"; // readable only while it is a new, empty tab
  } catch {
    fresh = false; // cross-origin: the vault is already open there
  }
  if (fresh) w.location.href = url;
  w.focus();
}

export async function kluisUrl(): Promise<string | null> {
  try {
    const r = await fetch("/config.json", { cache: "no-cache" });
    if (r.ok) {
      const c = (await r.json()) as { kluis_url?: string };
      if (c.kluis_url) return c.kluis_url;
    }
  } catch {
    // no config: derive below
  }
  return location.hostname.startsWith("cockpit.") ? `${location.protocol}//kluis.${location.hostname.slice(8)}/` : null;
}
const TOKEN_KEY = "cockpit.adminToken";

// The admin token lives in sessionStorage only: it is gone when the tab closes (design docs/ontwerp.md, phase 1).
export function getToken(): string | null {
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // Storage blocked: the token then lasts until the page reloads.
  }
  memoryToken = token;
}

let memoryToken: string | null = null;

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, token = getToken() ?? memoryToken): Promise<T> {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = text;
  }
  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "message" in data ? String((data as { message: unknown }).message) : response.statusText;
    throw new ApiError(response.status, message || `HTTP ${response.status}`);
  }
  return data as T;
}

export const api = {
  overview: (token?: string) => request<Overview>("GET", "/admin/overview", undefined, token),
  campaignStatus: (id: number) => request<CampaignStatus>("GET", `/admin/campaigns/${id}/status`),
  updateCampaign: (id: number, update: CampaignUpdate) => request<Campaign>("PATCH", `/admin/campaigns/${id}`, update),
  createCampaign: (campaign: NewCampaign) => request<{ id: number }>("POST", "/campaign", campaign),
  invite: (campaignId: number, count: number) => request<Invitation[]>("POST", `/admin/campaigns/${campaignId}/accounts`, { count }),
  /** A new invitation. For an active participant only with `reinvite`; `revoke_now` ends the old phone's access at once. */
  newInvitation: (accountId: number, again?: { reinvite: true; revoke_now: boolean }) =>
    request<Invitation>("POST", `/admin/accounts/${accountId}/invitation`, again),
  campaignMail: (id: number) => request<CampaignMail>("GET", `/admin/campaigns/${id}/mail`),
  setCampaignMail: (id: number, m: CampaignMail) => request<CampaignMail>("PUT", `/admin/campaigns/${id}/mail`, m),
  inventory: () => request<InventoryDevice[]>("GET", "/admin/inventory"),
  inventoryDevice: (id: number) => request<InventoryDevice>("GET", `/admin/inventory/${id}`),
  inventoryByMac: (mac: string) => request<InventoryDevice>("GET", `/admin/inventory/mac/${mac.replace(/:/g, "")}`),
  recordFlash: (report: FlashReport) => request<InventoryDevice>("POST", "/admin/inventory/flash", report),
  inventoryEvent: (id: number, change: InventoryChange) => request<InventoryDevice>("POST", `/admin/inventory/${id}/events`, change),
  /** Release a device by name, also when it is not in the inventory. */
  releaseDevice: (name: string, details?: string) =>
    request<{ released: string }>("POST", `/admin/devices/${encodeURIComponent(name)}/release`, details ? { details } : {}),
};

export function explain(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401 || error.status === 403) return t("De server accepteert dit beheertoken niet. Log opnieuw in met een geldig token.", "The server does not accept this admin token. Log in again with a valid token.");
    if (error.status === 404) return t("Niet gevonden. Misschien is het onderdeel verwijderd.", "Not found. Perhaps it was removed.");
    if (error.status === 502 || error.status === 503 || error.status === 504) return t("De server-API is niet bereikbaar. Probeer het later opnieuw.", "The server API cannot be reached. Try again later.");
    return t(`De server meldt: ${error.message} (HTTP ${error.status}).`, `The server says: ${error.message} (HTTP ${error.status}).`);
  }
  if (error instanceof TypeError) return t("Geen verbinding met de server. Controleer je netwerk of je VPN-verbinding.", "No connection to the server. Check your network or VPN connection.");
  return error instanceof Error ? error.message : String(error);
}
