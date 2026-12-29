// SPDX-License-Identifier: EUPL-1.2
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, KLUIS_TAB, api, explain, kluisUrl, openTab } from "../api";
import {
  accountStateLabel,
  ago,
  campaignPageUrl,
  campaignStateLabel,
  categoryLabel,
  DEFAULT_LANGUAGE,
  durationLabel,
  formatDate,
  formatDateTime,
  fromDateInput,
  LANGUAGES,
  sourceStateLabel,
  toDateInput,
} from "../format";
import type { AccountState, AccountStatus, Campaign, CampaignMail, CampaignStatus, Invitation, Source, SourceStatus } from "../types";
import { InvitationCards } from "./Invitations";
import { getThemePreference } from "../preferences";
import { t } from "../preferences";

const FILTERS: (AccountState | "all")[] = ["all", "attention", "incomplete", "invited", "active"];

export function CampaignPage({ id }: { id: number }) {
  const status = useQuery({ queryKey: ["campaign", id], queryFn: () => api.campaignStatus(id) });
  const [filter, setFilter] = useState<AccountState | "all">("all");

  if (status.isPending) return <p className="muted">{t("Campagne laden…", "Loading campaign…")}</p>;
  if (status.isError)
    return (
      <>
        <p className="error" role="alert">{explain(status.error)}</p>
        <a href="#/">{t("Terug naar de campagnes", "Back to the campaigns")}</a>
      </>
    );

  const data = status.data;
  const c = data.campaign;
  const shown = filter === "all" ? data.accounts : data.accounts.filter((a) => a.state === filter);

  return (
    <>
      <a href="#/" className="back">
        ← {t("Campagnes", "Campaigns")}
      </a>
      <div className="page-head">
        <div>
          <h1>
            {c.name} <span className={`pill campaign-${c.state}`}>{campaignStateLabel[c.state]}</span>
          </h1>
          <p className="muted">
            {c.app} · {formatDate(c.start_time)} – {formatDate(c.end_time)} · {t("lijst", "list")} {c.data_source_list || "–"} ·{" "}
            {/* info_url is the base of the campaign's pages; the app opens info/, faq/ and privacy/ under it. */}
            <a href={campaignPageUrl(c.info_url, "info", c.language, getThemePreference())} target="_blank" rel="noreferrer">
              {t("info", "info")}
            </a>{" "}
            ·{" "}
            <a href={campaignPageUrl(c.info_url, "faq", c.language, getThemePreference())} target="_blank" rel="noreferrer">
              {t("FAQ", "FAQ")}
            </a>{" "}
            ·{" "}
            <a href={campaignPageUrl(c.info_url, "privacy", c.language, getThemePreference())} target="_blank" rel="noreferrer">
              {t("privacy", "privacy")}
            </a>
          </p>
        </div>
        <p className="muted small">
          {t("Bijgewerkt", "Updated")} {formatDateTime(data.generated_at)}
          {status.isFetching ? t(" · verversen…", " · refreshing…") : ""}
        </p>
      </div>

      <div className="chips" role="group" aria-label={t("Filter deelnemers", "Filter participants")}>
        {FILTERS.map((f) => {
          const count = f === "all" ? data.accounts.length : (data.totals[f] ?? 0);
          return (
            <button
              key={f}
              type="button"
              className={`chip ${f !== "all" ? `account-${f}` : ""}`}
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
            >
              <span className="chip-count">{count}</span> {f === "all" ? t("Alle deelnemers", "All participants") : accountStateLabel[f]}
            </button>
          );
        })}
      </div>

      <StatusTable status={data} accounts={shown} campaign={c.name} />

      <section className="two-col">
        <InvitePanel campaign={c} />
        <SettingsPanel campaign={c} />
        <MailPanel campaign={c} />
      </section>

      <SourcesPanel sources={data.sources} />
    </>
  );
}

function StatusTable({ status, accounts, campaign }: { status: CampaignStatus; accounts: AccountStatus[]; campaign: string }) {
  const [renewed, setRenewed] = useState<Renewed | null>(null);
  const [renewError, setRenewError] = useState<string | null>(null);
  const [asking, setAsking] = useState<number | null>(null); // participant for whom "Opnieuw uitnodigen" is open
  const [revokeNow, setRevokeNow] = useState(false);
  const renew = useMutation({
    mutationFn: ({ id, again }: { id: number; again?: { revoke_now: boolean } }) =>
      api.newInvitation(id, again && { reinvite: true, revoke_now: again.revoke_now }),
    onSuccess: (invitation, { again }) => {
      setRenewed({ invitation, again: !!again, revoked: !!again?.revoke_now });
      setRenewError(null);
      setAsking(null);
    },
    onError: (e, { again }) =>
      setRenewError(
        again && e instanceof ApiError && e.status === 409
          ? t(
              "Deze server kan een actieve deelnemer nog niet opnieuw uitnodigen. Daarvoor is een server-api met korte uitnodigingscodes nodig.",
              "This server cannot invite an active participant again yet. That needs a server API with short invitation codes.",
            )
          : explain(e),
      ),
  });
  const ask = (id: number) => {
    setAsking(id);
    setRevokeNow(false);
    setRenewed(null);
    setRenewError(null);
  };

  if (status.accounts.length === 0)
    return <p className="panel muted">{t("Nog geen deelnemers. Maak hieronder uitnodigingen aan.", "No participants yet. Create invitations below.")}</p>;
  if (accounts.length === 0) return <p className="panel muted">{t("Geen deelnemers in deze selectie.", "No participants in this selection.")}</p>;

  return (
    <>
      <div className="table-wrap">
        <table className="matrix">
          <thead>
            <tr>
              <th>{t("Deelnemer", "Participant")}</th>
              <th>{t("Status", "State")}</th>
              {status.sources.map((s, i) => (
                <th key={i} title={`${categoryLabel[s.category] ?? s.category}; ${t("te laat na", "late after")} ${durationLabel(s.notification_threshold)}`}>
                  {s.name || `${t("Bron", "Source")} ${s.id}`}
                  {repeatNumber(status.sources, i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.id}>
                <td className="nowrap">
                  <strong>{a.id}</strong>
                  <div className="muted small">{a.activated_at ? `${t("actief sinds", "active since")} ${formatDate(a.activated_at)}` : t("nog niet geactiveerd", "not activated yet")}</div>
                </td>
                <td>
                  <span className={`pill account-${a.state}`}>{accountStateLabel[a.state]}</span>
                  {a.state === "invited" && (
                    <div>
                      <button type="button" className="link small" disabled={renew.isPending} onClick={() => renew.mutate({ id: a.id })}>
                        {t("Nieuwe link", "New link")}
                      </button>
                    </div>
                  )}
                  {a.activated_at != null && (
                    <div>
                      <button type="button" className="link small" disabled={renew.isPending} onClick={() => ask(a.id)}>
                        {t("Opnieuw uitnodigen", "Invite again")}
                      </button>
                    </div>
                  )}
                </td>
                {status.sources.map((s, i) => (
                  <SourceCell key={i} source={s} status={a.sources[i]} />
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {asking !== null && (
        <div className="panel">
          <div className="panel-head">
            <h2>
              {t("Deelnemer", "Participant")} {asking} {t("opnieuw uitnodigen", "invite again")}
            </h2>
            <button type="button" className="link" onClick={() => setAsking(null)}>
              {t("Annuleren", "Cancel")}
            </button>
          </div>
          <p>
            {t(
              "Voor een nieuwe telefoon, of als de app is verwijderd. De deelnemer krijgt een nieuwe uitnodiging, 14 dagen geldig. Account, metingen en apparaten blijven zoals ze zijn; de apparaten blijven gewoon meten en hoeven niet opnieuw gekoppeld te worden.",
              "For a new phone, or when the app was removed. The participant gets a new invitation, valid for 14 days. Account, measurements and devices stay as they are; the devices keep measuring and need not be paired again.",
            )}
          </p>
          <label className="check">
            <input type="checkbox" checked={revokeNow} onChange={(e) => setRevokeNow(e.target.checked)} />
            {t("Telefoon kwijt of gestolen: oude telefoon nu meteen afsluiten", "Phone lost or stolen: cut off the old phone right now")}
          </label>
          <p className="hint">
            {revokeNow
              ? t("De oude telefoon heeft meteen geen toegang meer tot de gegevens van deze deelnemer.", "The old phone loses access to this participant's data at once.")
              : t(
                  "De oude telefoon blijft werken tot de nieuwe uitnodiging gebruikt is. Wordt die nooit gebruikt, dan verandert er niets.",
                  "The old phone keeps working until the new invitation is used. If it never is, nothing changes.",
                )}
          </p>
          <div className="row">
            <button type="button" className="primary" disabled={renew.isPending} onClick={() => renew.mutate({ id: asking, again: { revoke_now: revokeNow } })}>
              {renew.isPending ? t("Bezig…", "Working…") : t("Nieuwe uitnodiging maken", "Create new invitation")}
            </button>
          </div>
        </div>
      )}
      {renewError && <p className="error" role="alert">{renewError}</p>}
      {renewed && (
        <div className="panel">
          <div className="panel-head">
            <h2>
              {renewed.again ? t("Nieuwe uitnodiging voor deelnemer", "New invitation for participant") : t("Nieuwe link voor deelnemer", "New link for participant")}{" "}
              {renewed.invitation.account_id}
            </h2>
            <button type="button" className="link" onClick={() => setRenewed(null)}>
              {t("Sluiten", "Close")}
            </button>
          </div>
          <InvitationCards campaign={campaign} invitations={[renewed.invitation]} />
          <p className="hint">
            {!renewed.again
              ? t("De oude link blijft ook geldig zolang de deelnemer nog niet geactiveerd is.", "The old link also stays valid as long as the participant has not activated yet.")
              : renewed.revoked
                ? t("14 dagen geldig, één keer te gebruiken. De oude telefoon is afgesloten.", "Valid for 14 days, usable once. The old phone has been cut off.")
                : t("14 dagen geldig, één keer te gebruiken. De oude telefoon werkt tot deze uitnodiging gebruikt is.", "Valid for 14 days, usable once. The old phone works until this invitation is used.")}
          </p>
          <p className="hint">
            {t(
              "Gebruik je de lokale kluis voor mail of verzendvel? Maak de nieuwe uitnodiging dan daar: een uitnodiging van hier komt niet in de kluis.",
              "Do you use the local vault for mail or shipping sheet? Then create the new invitation there: an invitation made here does not reach the vault.",
            )}
          </p>
        </div>
      )}
    </>
  );
}

/** The invitation the server just made, and whether it re-invites an active participant. */
interface Renewed {
  invitation: Invitation;
  again: boolean;
  revoked: boolean;
}

/** " (2)" for the second time the same type is in the campaign's list, otherwise nothing. */
function repeatNumber(sources: Source[], index: number): string {
  const same = (s: Source) => s.id === sources[index].id;
  return sources.filter(same).length > 1 ? ` (${sources.slice(0, index + 1).filter(same).length})` : "";
}

function SourceCell({ source, status }: { source: Source; status?: SourceStatus }) {
  if (!status) return <td>–</td>;
  const detail =
    status.state === "missing"
      ? ""
      : status.latest_upload
        ? `${t("laatste data", "latest data")} ${ago(status.latest_upload)}`
        : `${t("gekoppeld", "connected")} ${ago(status.activated_at)}`;
  return (
    <td className={`cell source-${status.state}`} title={`${source.name}: ${sourceStateLabel[status.state]}${status.instance ? ` (${status.instance})` : ""}`}>
      <span className="dot" aria-hidden="true" />
      <span>{sourceStateLabel[status.state]}</span>
      {detail && <div className="muted small">{detail}</div>}
    </td>
  );
}

function InvitePanel({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const [count, setCount] = useState(1);
  const invite = useMutation({
    mutationFn: () => api.invite(campaign.id, count),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["campaign", campaign.id] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
  });

  return (
    <div className="panel">
      <h2>{t("Deelnemers uitnodigen", "Invite participants")}</h2>
      <p className="muted">
        {t(
          "Elke uitnodiging maakt een pseudoniem account in deze campagne met een persoonlijke activeringslink voor de app. De Cockpit slaat geen namen of e-mailadressen op; houd de koppeling tussen deelnemer en nummer bij in je eigen administratie.",
          "Each invitation creates a pseudonymous account in this campaign with a personal activation link for the app. The Cockpit stores no names or e-mail addresses; keep the link between participant and number in your own administration.",
        )}
      </p>
      <form
        className="row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          invite.mutate();
        }}
      >
        <label htmlFor="count">{t("Aantal", "Number")}</label>
        <input id="count" type="number" min={1} max={200} value={count} onChange={(e) => setCount(Math.max(1, Math.min(200, Number(e.target.value) || 1)))} />
        <button type="submit" className="primary" disabled={invite.isPending || campaign.state === "ended"}>
          {invite.isPending ? t("Bezig…", "Working…") : t("Uitnodigingen maken", "Create invitations")}
        </button>
      </form>
      {campaign.state === "ended" && <p className="hint">{t("Deze campagne is afgelopen; verleng de einddatum om nog iemand uit te nodigen.", "This campaign has ended; extend the end date to invite anyone else.")}</p>}
      {invite.isError && <p className="error" role="alert">{explain(invite.error)}</p>}
      {invite.data && <InvitationCards campaign={campaign.name} invitations={invite.data} />}
    </div>
  );
}

function SettingsPanel({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const [infoURL, setInfoURL] = useState(campaign.info_url);
  const [language, setLanguage] = useState(campaign.language ?? DEFAULT_LANGUAGE);
  const [start, setStart] = useState(toDateInput(campaign.start_time));
  const [end, setEnd] = useState(toDateInput(campaign.end_time));
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      api.updateCampaign(campaign.id, {
        info_url: infoURL.trim() !== campaign.info_url ? infoURL.trim() : undefined,
        language: language !== (campaign.language ?? DEFAULT_LANGUAGE) ? language : undefined,
        start_time: start !== toDateInput(campaign.start_time) ? fromDateInput(start) : undefined,
        end_time: end !== toDateInput(campaign.end_time) ? fromDateInput(end) : undefined,
      }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ["campaign", campaign.id] });
      queryClient.invalidateQueries({ queryKey: ["overview"] });
    },
  });
  const startUnix = fromDateInput(start);
  const endUnix = fromDateInput(end);
  const invalid = startUnix !== undefined && endUnix !== undefined && endUnix <= startUnix;

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        save.mutate();
      }}
    >
      <h2>{t("Instellingen", "Settings")}</h2>
      <label htmlFor="language">{t("Taal van de campagne", "Language of the campaign")}</label>
      <select id="language" value={language} onChange={(e) => setLanguage(e.target.value)}>
        {LANGUAGES.map((l) => (
          <option key={l.code} value={l.code}>
            {l.label} ({l.code})
          </option>
        ))}
      </select>
      <label htmlFor="info">{t("Adres van de campagnepagina's", "Address of the campaign pages")}</label>
      <input id="info" type="url" value={infoURL} onChange={(e) => setInfoURL(e.target.value)} required />
      <p className="hint">
        {t(
          "De app opent daaronder info/, faq/ en privacy/, bijvoorbeeld",
          "The app opens info/, faq/ and privacy/ under it, for example",
        )}{" "}
        <a href={campaignPageUrl(infoURL, "info", language, getThemePreference())} target="_blank" rel="noreferrer" className="mono">
          {campaignPageUrl(infoURL, "info", language)}
        </a>
      </p>
      <div className="row">
        <div>
          <label htmlFor="start">Start</label>
          <input id="start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </div>
        <div>
          <label htmlFor="end">{t("Einde", "End")}</label>
          <input id="end" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </div>
      </div>
      {invalid && <p className="error">{t("De einddatum moet na de startdatum liggen.", "The end date must be after the start date.")}</p>}
      <p className="hint">{t("Een datum leegmaken kan nog niet; app en lijst van een lopende campagne wijzig je niet.", "A date cannot be cleared yet; the app and list of a running campaign do not change.")}</p>
      {save.isError && <p className="error" role="alert">{explain(save.error)}</p>}
      <div className="row">
        <button type="submit" className="primary" disabled={save.isPending || invalid}>
          {save.isPending ? t("Opslaan…", "Saving…") : t("Opslaan", "Save")}
        </button>
        {saved && !save.isPending && <span className="ok-text">{t("Opgeslagen", "Saved")}</span>}
      </div>
    </form>
  );
}

/** Admin decision per campaign: may it use the mail facility of energiegedrag.nl (invitations, helpdesk alias)? */
function MailPanel({ campaign }: { campaign: Campaign }) {
  const queryClient = useQueryClient();
  const setting = useQuery({ queryKey: ["campaign-mail", campaign.id], queryFn: () => api.campaignMail(campaign.id) });
  const [alias, setAlias] = useState<string | null>(null);
  const kluis = useQuery({ queryKey: ["kluis-url"], queryFn: kluisUrl, staleTime: Infinity, refetchInterval: false }).data;
  const save = useMutation({
    mutationFn: (m: CampaignMail) => api.setCampaignMail(campaign.id, m),
    onSuccess: (m) => {
      queryClient.setQueryData(["campaign-mail", campaign.id], m);
      setAlias(null);
    },
  });
  if (setting.isPending) return <div className="panel muted">{t("Mailinstelling laden…", "Loading mail setting…")}</div>;
  if (setting.isError) return <div className="panel error">{explain(setting.error)}</div>;
  const m = setting.data;
  const aliasValue = alias ?? m.helpdesk_alias;
  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate({ enabled: m.enabled, helpdesk_alias: aliasValue.trim().toLowerCase() });
      }}
    >
      <h2>{t("E-mail via energiegedrag.nl", "E-mail through energiegedrag.nl")}</h2>
      <label className="check">
        <input type="checkbox" checked={m.enabled} disabled={save.isPending} onChange={(e) => save.mutate({ enabled: e.target.checked, helpdesk_alias: m.helpdesk_alias })} />
        {t("Deze campagne mag de mailfaciliteit van energiegedrag.nl gebruiken", "This campaign may use the mail facility of energiegedrag.nl")}
      </label>
      <p className="hint">
        {t(
          "Standaard uit. Uit betekent: de campagnebeheerder mailt uitnodigingen met het eigen mailprogramma, vanuit de",
          "Off by default. Off means: the campaign manager mails invitations with their own mail program, from the",
        )}{" "}
        {kluis ? (
          <a href={kluis} target={KLUIS_TAB} onClick={(e) => openTab(e, kluis, KLUIS_TAB)}>
            {t("lokale kluis", "local vault")}
          </a>
        ) : (
          t("lokale kluis", "local vault")
        )}
        . {t("Er worden nergens mailwachtwoorden opgeslagen.", "No mail passwords are stored anywhere.")}
      </p>
      <label htmlFor="alias">{t("Helpdeskadres van deze campagne", "Helpdesk address of this campaign")}</label>
      <input id="alias" type="email" placeholder="helpdesk-winter@energiegedrag.nl" value={aliasValue} onChange={(e) => setAlias(e.target.value)} />
      {save.isError && <p className="error" role="alert">{explain(save.error)}</p>}
      <div className="row">
        <button type="submit" disabled={save.isPending || alias === null}>
          {t("Opslaan", "Save")}
        </button>
      </div>
    </form>
  );
}

function SourcesPanel({ sources }: { sources: Source[] }) {
  return (
    <details className="panel">
      <summary>
        {t("Databronnen van deze campagne", "Data sources of this campaign")} ({sources.length})
      </summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t("Databron", "Data source")}</th>
              <th>{t("Soort", "Kind")}</th>
              <th>{t("Uploadschema", "Upload schedule")}</th>
              <th>{t("Te laat na", "Late after")}</th>
            </tr>
          </thead>
          <tbody>
            {sources.map((s, i) => (
              <tr key={i}>
                <td>{s.name || `${t("Bron", "Source")} ${s.id}`}</td>
                <td>{categoryLabel[s.category] ?? s.category}</td>
                <td className="mono small">{s.upload_schedule || "–"}</td>
                <td>{durationLabel(s.notification_threshold)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
