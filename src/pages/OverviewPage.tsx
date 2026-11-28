// SPDX-License-Identifier: EUPL-1.2
import { useQuery } from "@tanstack/react-query";
import { api, explain } from "../api";
import { campaignStateLabel, formatDate, formatDateTime } from "../format";
import { ManualsPanel } from "./ManualsPanel";
import { t } from "../preferences";

export function OverviewPage() {
  const overview = useQuery({ queryKey: ["overview"], queryFn: () => api.overview() });

  if (overview.isPending) return <p className="muted">{t("Campagnes laden…", "Loading campaigns…")}</p>;
  if (overview.isError) return <p className="error" role="alert">{explain(overview.error)}</p>;

  const { campaigns, apps, data_source_lists: lists } = overview.data;
  const running = campaigns.filter((c) => c.state === "running").length;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t("Campagnes", "Campaigns")}</h1>
          <p className="muted">
            {campaigns.length === 0
              ? t("Nog geen campagnes.", "No campaigns yet.")
              : t(
                  `${campaigns.length} campagne${campaigns.length === 1 ? "" : "s"}, waarvan ${running} lopend. Bijgewerkt ${formatDateTime(overview.data.generated_at)}.`,
                  `${campaigns.length} campaign${campaigns.length === 1 ? "" : "s"}, ${running} running. Updated ${formatDateTime(overview.data.generated_at)}.`,
                )}
          </p>
        </div>
        <a className="button primary" href="#/nieuw">
          {t("Nieuwe campagne", "New campaign")}
        </a>
      </div>

      {campaigns.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t("Campagne", "Campaign")}</th>
                <th>{t("Status", "State")}</th>
                <th>{t("Looptijd", "Period")}</th>
                <th className="num">{t("Deelnemers", "Participants")}</th>
                <th className="num">{t("Geactiveerd", "Activated")}</th>
                <th>{t("Databronnen", "Data sources")}</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map((c) => (
                <tr key={c.id}>
                  <td>
                    <a href={`#/campagne/${c.id}`}>{c.name}</a>
                    <div className="muted small">{c.app}</div>
                  </td>
                  <td>
                    <span className={`pill campaign-${c.state}`}>{campaignStateLabel[c.state]}</span>
                  </td>
                  <td className="nowrap">
                    {formatDate(c.start_time)} – {formatDate(c.end_time)}
                  </td>
                  <td className="num">{c.accounts}</td>
                  <td className="num">
                    {c.activated}
                    {c.accounts > 0 && <span className="muted small"> ({Math.round((100 * c.activated) / c.accounts)}%)</span>}
                  </td>
                  <td>{c.data_source_list || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="two-col">
        <div className="panel">
          <h2>Apps</h2>
          {apps.length === 0 ? (
            <p className="muted">{t("Nog geen app ingericht.", "No app set up yet.")}</p>
          ) : (
            <ul className="plain">
              {apps.map((a) => (
                <li key={a.id}>
                  <strong>{a.name}</strong>
                  <div className="muted small mono">{a.provisioning_url_template}</div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="panel">
          <h2>{t("Databronnenlijsten", "Data source lists")}</h2>
          {lists.length === 0 ? (
            <p className="muted">{t("Nog geen lijsten ingericht.", "No lists set up yet.")}</p>
          ) : (
            <ul className="plain">
              {lists.map((l) => (
                <li key={l.id}>
                  <strong>{l.name}</strong> <span className="muted small">({l.items} {t("databronnen", "data sources")})</span>
                </li>
              ))}
            </ul>
          )}
          <p className="hint">
            {t(
              "Apps, apparaattypes en lijsten maak je nu nog via de beheer-API van needforheat-server-api; dat komt in een volgende versie in de Cockpit.",
              "Apps, device types and lists are still created through the admin API of needforheat-server-api; a later version brings that into the Cockpit.",
            )}
          </p>
        </div>
        <ManualsPanel />
      </section>
    </>
  );
}
