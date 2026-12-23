// SPDX-License-Identifier: EUPL-1.2
// Response types of the /admin routes of needforheat-server-api (package needforheat/cockpit). Times are Unix seconds.

export type CampaignState = "planned" | "running" | "ended";
export type SourceState = "missing" | "waiting" | "ok" | "late";
export type AccountState = "invited" | "active" | "incomplete" | "attention";

export interface App {
  id: number;
  name: string;
  provisioning_url_template: string;
  oauth_redirect_url: string;
}

export interface DataSourceList {
  id: number;
  name: string;
  items: number;
}

export interface Campaign {
  id: number;
  name: string;
  app: string;
  info_url: string;
  language?: string; // default language of the campaign (BCP 47), e.g. nl-NL; older servers leave it out
  start_time: number | null;
  end_time: number | null;
  state: CampaignState;
  data_source_list_id: number;
  data_source_list: string;
  accounts: number;
  activated: number;
}

export interface Overview {
  apps: App[];
  campaigns: Campaign[];
  data_source_lists: DataSourceList[];
  generated_at: number;
}

export interface Source {
  id: number;
  category: "device_type" | "energy_query_type" | "cloud_feed_type" | string;
  name: string;
  upload_schedule: string;
  notification_threshold: string;
}

export interface SourceStatus {
  source_id: number;
  instance?: string;
  activated_at: number | null;
  latest_upload: number | null;
  state: SourceState;
}

export interface AccountStatus {
  id: number;
  activated_at: number | null;
  state: AccountState;
  sources: SourceStatus[];
}

export interface CampaignStatus {
  campaign: Campaign;
  sources: Source[];
  accounts: AccountStatus[];
  totals: Record<AccountState, number>;
  generated_at: number;
}

export interface CampaignUpdate {
  info_url?: string;
  language?: string;
  start_time?: number;
  end_time?: number;
}

export interface Invitation {
  account_id: number;
  invitation_url: string;
}

// Body of the existing POST /campaign route: app and data source list are looked up by name.
export interface NewCampaign {
  name: string;
  app: { name: string };
  info_url: string;
  language?: string;
  start_time?: number;
  end_time?: number;
  data_source_list: { name: string };
}

// Device inventory of the flash station (package needforheat/inventory).
export type InventoryState = "flashed" | "assigned" | "shipped" | "returned" | "erased";
export type InventoryEventName = "flash" | "assign" | "ship" | "return" | "release" | "erase" | "note";

export interface InventoryEvent {
  id: number;
  at: number;
  event: InventoryEventName;
  state: InventoryState;
  account_id: number | null;
  details: string;
}

export interface InventoryDevice {
  id: number;
  mac: string;
  chip: string;
  device_type: string;
  name: string;
  firmware: string;
  firmware_version: string;
  state: InventoryState;
  account_id: number | null;
  note: string;
  created_at: number;
  updated_at: number;
  in_use: { account_id: number; campaign_id: number; activated_at: number | null } | null;
  events?: InventoryEvent[];
}

export interface FlashReport {
  mac: string;
  chip: string;
  device_type: string;
  name: string;
  firmware: string;
  firmware_version: string;
  force?: boolean;
  /** Connects again as a new device (same or another participant): archive the device row the app activated, remove the account link. */
  release?: boolean;
  /** Repaired for the same participant: keep the account; the device is returned, ready to ship back. */
  keep_account?: boolean;
  /** With keep_account: the new activation secret (PoP) from the QR code; the server replaces the stored hash. */
  activation_secret?: string;
}

export interface InventoryChange {
  event: Exclude<InventoryEventName, "flash">;
  account_id?: number;
  details?: string;
}

// Mail setting per campaign (PUT by the admin): may it use the mail facility of energiegedrag.nl.
export interface CampaignMail {
  campaign_id?: number;
  enabled: boolean;
  helpdesk_alias: string;
  updated_at?: number | null;
}
