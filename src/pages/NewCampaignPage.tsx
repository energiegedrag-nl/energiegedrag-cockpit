// SPDX-License-Identifier: EUPL-1.2
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, explain } from "../api";
import { campaignPageUrl, DEFAULT_LANGUAGE, fromDateInput, LANGUAGES } from "../format";
import { getThemePreference } from "../preferences";
import { t } from "../preferences";

export function NewCampaignPage() {
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ["overview"], queryFn: () => api.overview() });
  const [name, setName] = useState("");
  const [app, setApp] = useState("");
  const [list, setList] = useState("");
  const [infoURL, setInfoURL] = useState("https://manuals.energiegedrag.nl/campaigns/generic");
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");

  const create = useMutation({
    mutationFn: () =>
      api.createCampaign({
        name: name.trim(),
        app: { name: app },
        info_url: infoURL.trim(),
        language,
        start_time: fromDateInput(start),
        end_time: fromDateInput(end),
        data_source_list: { name: list },
      }),
    onSuccess: (campaign) => {
      queryClient.invalidateQueries({ queryKey: ["overview"] });
      location.hash = campaign?.id ? `#/campagne/${campaign.id}` : "#/";
    },
  });

  if (overview.isPending) return <p className="muted">{t("Laden…", "Loading…")}</p>;
  if (overview.isError) return <p className="error" role="alert">{explain(overview.error)}</p>;

  const { apps, data_source_lists: lists, campaigns } = overview.data;
  const startUnix = fromDateInput(start);
  const endUnix = fromDateInput(end);
  const invalidDates = startUnix !== undefined && endUnix !== undefined && endUnix <= startUnix;
  const duplicate = campaigns.some((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  const usedInfo = campaigns.some((c) => c.info_url === infoURL.trim());

  function submit(e: FormEvent) {
    e.preventDefault();
    create.mutate();
  }

  if (apps.length === 0 || lists.length === 0) {
    return (
      <>
        <h1>{t("Nieuwe campagne", "New campaign")}</h1>
        <p className="panel">
          {t("Voor een campagne zijn een app en een databronnenlijst nodig.", "A campaign needs an app and a data source list.")}{" "}
          {apps.length === 0 ? t("Er is nog geen app. ", "There is no app yet. ") : ""}
          {lists.length === 0 ? t("Er is nog geen databronnenlijst. ", "There is no data source list yet. ") : ""}
          {t("Richt die eerst in via de beheer-API van needforheat-server-api.", "Set them up first through the admin API of needforheat-server-api.")}
        </p>
      </>
    );
  }

  return (
    <>
      <a href="#/" className="back">
        ← {t("Campagnes", "Campaigns")}
      </a>
      <h1>{t("Nieuwe campagne", "New campaign")}</h1>
      <form className="panel form" onSubmit={submit}>
        <label htmlFor="name">{t("Naam", "Name")}</label>
        <input id="name" value={name} onChange={(e) => setName(e.target.value)} required placeholder={t("Bijvoorbeeld: Winter 2026 Zwolle", "For example: Winter 2026 Zwolle")} />
        {duplicate && <p className="error">{t("Er bestaat al een campagne met deze naam.", "A campaign with this name already exists.")}</p>}

        <div className="row">
          <div>
            <label htmlFor="app">App</label>
            <select id="app" value={app} onChange={(e) => setApp(e.target.value)} required>
              <option value="">{t("Kies een app", "Choose an app")}</option>
              {apps.map((a) => (
                <option key={a.id} value={a.name}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="list">{t("Databronnenlijst", "Data source list")}</label>
            <select id="list" value={list} onChange={(e) => setList(e.target.value)} required>
              <option value="">{t("Kies een lijst", "Choose a list")}</option>
              {lists.map((l) => (
                <option key={l.id} value={l.name}>
                  {l.name} ({l.items})
                </option>
              ))}
            </select>
          </div>
        </div>

        <label htmlFor="language">{t("Taal van de campagne", "Language of the campaign")}</label>
        <select id="language" value={language} onChange={(e) => setLanguage(e.target.value)}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label} ({l.code})
            </option>
          ))}
        </select>
        <p className="small muted">{t("Voor teksten op de meetapparaten, de handleidingen en de uitnodigingen.", "For texts on the measuring devices, the manuals and the invitations.")}</p>

        <label htmlFor="info">{t("Adres van de campagnepagina's", "Address of the campaign pages")}</label>
        <input id="info" type="url" value={infoURL} onChange={(e) => setInfoURL(e.target.value)} required />
        <p className="small muted">
          {t("De app opent", "The app opens")} <code>{t("<deze URL>", "<this URL>")}/info/</code>, <code>/faq/</code> {t("en", "and")}{" "}
          <code>/privacy/</code> {t("met de taal erachter, hier", "followed by the language, here")}{" "}
          <a href={campaignPageUrl(infoURL, "info", language, getThemePreference())} target="_blank" rel="noreferrer" className="mono">
            {campaignPageUrl(infoURL, "info", language)}
          </a>
          .{" "}
          {t(
            "Op manuals.energiegedrag.nl is de basis een map in needforheat-manuals:",
            "On manuals.energiegedrag.nl the base is a folder in needforheat-manuals:",
          )}{" "}
          <code>…/campaigns/generic</code> {t("of", "or")} <code>…/campaigns/&lt;{t("naam", "name")}&gt;</code>
          {t(", niet", ", not")} <code>…/campaigns/generic/&lt;{t("naam", "name")}&gt;</code>.
        </p>
        {usedInfo && <p className="error">{t("Elke campagne heeft een eigen infopagina; deze is al in gebruik.", "Each campaign has its own information pages; these are already in use.")}</p>}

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
        {invalidDates && <p className="error">{t("De einddatum moet na de startdatum liggen.", "The end date must be after the start date.")}</p>}
        <p className="hint">{t("Zonder startdatum staat de campagne op Gepland. Deelnemers uitnodigen kan daarna op de campagnepagina.", "Without a start date the campaign is Planned. Invite participants on the campaign page afterwards.")}</p>

        {create.isError && <p className="error" role="alert">{explain(create.error)}</p>}
        <button type="submit" className="primary" disabled={create.isPending || invalidDates || duplicate || usedInfo || !name.trim()}>
          {create.isPending ? t("Aanmaken…", "Creating…") : t("Campagne aanmaken", "Create campaign")}
        </button>
      </form>
    </>
  );
}
