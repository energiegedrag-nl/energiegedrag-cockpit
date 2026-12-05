// SPDX-License-Identifier: EUPL-1.2
import { locale, t } from "./preferences";
import type { AccountState, CampaignState, InventoryEventName, InventoryState, SourceState } from "./types";

export const campaignStateLabel: Record<CampaignState, string> = {
  get planned() {
    return t("Gepland", "Planned");
  },
  get running() {
    return t("Loopt", "Running");
  },
  get ended() {
    return t("Afgelopen", "Ended");
  },
};

export const accountStateLabel: Record<AccountState, string> = {
  get invited() {
    return t("Uitgenodigd", "Invited");
  },
  get active() {
    return t("Actief", "Active");
  },
  get incomplete() {
    return t("Onvolledig", "Incomplete");
  },
  get attention() {
    return t("Aandacht nodig", "Needs attention");
  },
};

export const sourceStateLabel: Record<SourceState, string> = {
  get missing() {
    return t("Niet gekoppeld", "Not connected");
  },
  get waiting() {
    return t("Wacht op eerste data", "Waiting for first data");
  },
  get ok() {
    return t("Op tijd", "On time");
  },
  get late() {
    return t("Te laat", "Late");
  },
};

export const inventoryStateLabel: Record<InventoryState, string> = {
  get flashed() {
    return t("Op voorraad", "In stock");
  },
  get assigned() {
    return t("Toegewezen", "Assigned");
  },
  get shipped() {
    return t("Uitgegeven", "Handed out");
  },
  get returned() {
    return t("Ingenomen", "Returned");
  },
  get erased() {
    return t("Gewist", "Erased");
  },
};

export const inventoryEventLabel: Record<InventoryEventName, string> = {
  get flash() {
    return t("Geflasht", "Flashed");
  },
  get assign() {
    return t("Toegewezen", "Assigned");
  },
  get ship() {
    return t("Uitgegeven", "Handed out");
  },
  get return() {
    return t("Ingenomen", "Returned");
  },
  get release() {
    return t("Vrijgegeven", "Released");
  },
  get erase() {
    return t("Gewist", "Erased");
  },
  get note() {
    return t("Notitie", "Note");
  },
};

/** "energiegedrag-nl/needforheat-p1-reader-firmware" -> "p1-reader" */
export function firmwareLabel(repo: string): string {
  return repo.replace(/^.*\//, "").replace(/^(needforheat|nfh|twomes)-/, "").replace(/-firmware$/, "");
}

export const categoryLabel: Record<string, string> = {
  get device_type() {
    return t("Meetapparaat", "Measuring device");
  },
  get energy_query_type() {
    return t("Vragenlijst", "Questionnaire");
  },
  get cloud_feed_type() {
    return t("Cloudkoppeling", "Cloud connection");
  },
};

export function formatDate(unix: number | null | undefined): string {
  return unix ? new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", year: "numeric" }).format(new Date(unix * 1000)) : "–";
}

export function formatDateTime(unix: number | null | undefined): string {
  return unix
    ? new Intl.DateTimeFormat(locale(), { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(unix * 1000))
    : "–";
}

/** "5 min geleden", "3 uur geleden", "2 dagen geleden" (or English); "–" without a time. */
export function ago(unix: number | null | undefined, now: number = Date.now() / 1000): string {
  if (!unix) return "–";
  const s = Math.max(0, Math.round(now - unix));
  if (s < 90) return t("zojuist", "just now");
  const min = Math.round(s / 60);
  if (min < 90) return t(`${min} min geleden`, `${min} min ago`);
  const hours = Math.round(s / 3600);
  if (hours < 36) return t(`${hours} uur geleden`, hours === 1 ? "1 hour ago" : `${hours} hours ago`);
  const days = Math.round(s / 86400);
  return days === 1 ? t("1 dag geleden", "1 day ago") : t(`${days} dagen geleden`, `${days} days ago`);
}

/** ISO 8601 duration ("P1D", "PT12H") in words; the raw text if it cannot be read. */
export function durationLabel(iso: string): string {
  if (!iso) return t("geen", "none");
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?$/.exec(iso);
  if (!m || iso === "P" || iso === "PT") return iso;
  const parts: string[] = [];
  if (m[1]) parts.push(m[1] === "1" ? t("1 dag", "1 day") : t(`${m[1]} dagen`, `${m[1]} days`));
  if (m[2]) parts.push(m[2] === "1" ? t("1 uur", "1 hour") : t(`${m[2]} uur`, `${m[2]} hours`));
  if (m[3]) parts.push(`${m[3]} min`);
  return parts.join(" ");
}

/** Value for <input type="date"> from Unix seconds (local date). */
export function toDateInput(unix: number | null | undefined): string {
  if (!unix) return "";
  const d = new Date(unix * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Unix seconds of local midnight of an <input type="date"> value; undefined when empty or invalid. */
export function fromDateInput(value: string): number | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? undefined : Math.floor(d.getTime() / 1000);
}

/** Languages a campaign can have (the server accepts any BCP 47 tag like "nl-NL"; these are the ones with texts). */
export const LANGUAGES: { code: string; label: string }[] = [
  { code: "nl-NL", label: "Nederlands" },
  { code: "en-US", label: "English" },
];
export const DEFAULT_LANGUAGE = "nl-NL";

/**
 * A page of a campaign: info_url is the base of the campaign's pages, and the app opens info/, faq/ and privacy/
 * under it, in the campaign's language (as InfoScreen in needforheat-gearup-app does). The base itself has no page.
 */
export function campaignPageUrl(base: string, page: "info" | "faq" | "privacy", language?: string | null, theme?: string): string {
  const root = base.trim().replace(/\/+$/, "");
  // ?theme= (light, dark or system): the manual pages then follow the Cockpit's choice instead of the computer's.
  return `${root}/${page}/${language ? `${language}/` : ""}${theme ? `?theme=${theme}` : ""}`;
}
