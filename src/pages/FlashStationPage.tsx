// SPDX-License-Identifier: EUPL-1.2
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api, explain, getToken } from "../api";
import { connect, disconnect, eraseAll, FLASH_BAUD, flash, resetAndWatch, SAFE_FLASH_BAUD, serialSupported, type Connection } from "../flash/esp";
import { becomesOtherType, loadImages, loadIndex, loadMirrorStatus, refreshMirror, sortFirmware, type FirmwareEntry } from "../flash/firmware";
import { findProvisioning, nameMatchesMac, type Provisioning } from "../flash/provisioning";
import { firmwareLabel, formatDateTime, inventoryStateLabel } from "../format";
import type { InventoryDevice } from "../types";
import { DeviceLabel, printLabel } from "./DeviceLabel";
import { FlashProgress } from "../flash/FlashProgress";
import { t } from "../preferences";

type Step =
  | { kind: "idle" }
  | { kind: "connecting" }
  | { kind: "connected" }
  | { kind: "busy"; what: string; progress?: number }
  | { kind: "done"; device: InventoryDevice; provisioning: Provisioning | null }
  | { kind: "erased"; device: InventoryDevice | null };

const entryKey = (e: FirmwareEntry) => `${e.repo}@${e.tag}/${e.variant}`;

/**
 * "Gespiegeld <tijd>" plus "Nu ophalen": the mirror fetches the firmware releases every 6 hours; a release that was just
 * published can be fetched at once (mirror/mirror.py, MIRROR_TRIGGER; nginx checks the admin token first).
 */
function MirrorRefresh({ generatedAt, disabled }: { generatedAt: number; disabled: boolean }) {
  const queryClient = useQueryClient();
  const [asked, setAsked] = useState<number | null>(null); // unix time of the click
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const status = useQuery({
    queryKey: ["firmware-mirror-status"],
    queryFn: loadMirrorStatus,
    refetchInterval: (q) => (asked !== null || q.state.data?.running ? 3000 : 60000),
  });
  const s = status.data;
  const busy = asked !== null || !!s?.running || !!s?.requested;

  useEffect(() => {
    if (asked === null || !s) return;
    if (!s.running && !s.requested && s.finished_at >= asked) {
      setAsked(null);
      void queryClient.invalidateQueries({ queryKey: ["firmware-index"] });
      const n = s.problems.length;
      const problems = n ? t(` ${n} melding${n === 1 ? "" : "en"}, zie hieronder.`, ` ${n} message${n === 1 ? "" : "s"}, see below.`) : "";
      setMessage(
        s.ok
          ? t(`Klaar: ${s.builds} build${s.builds === 1 ? "" : "s"} beschikbaar.${problems}`, `Done: ${s.builds} build${s.builds === 1 ? "" : "s"} available.${problems}`)
          : t(`Ophalen mislukt.${problems}`, `Fetching failed.${problems}`),
      );
    } else if (Date.now() / 1000 - asked > 600) {
      setAsked(null);
      setFailure(t("De spiegel is na 10 minuten nog niet klaar; kijk in het log van firmware-mirror.", "The mirror is not done after 10 minutes; see the log of firmware-mirror."));
    }
  }, [asked, s, queryClient]);

  async function onClick() {
    setMessage(null);
    setFailure(null);
    const now = Math.floor(Date.now() / 1000);
    try {
      await refreshMirror(getToken());
      setAsked(now);
      void status.refetch();
    } catch (e) {
      setFailure(explain(e));
    }
  }

  const last = s?.finished_at || generatedAt;
  return (
    <div className="mirror-refresh">
      <p className="hint">
        {t("Gespiegeld", "Mirrored")} {formatDateTime(last)}
        {s?.next_run_at ? t(`; volgende keer vanzelf ${formatDateTime(s.next_run_at)}`, `; next time by itself ${formatDateTime(s.next_run_at)}`) : ""}.{" "}
        <button type="button" onClick={onClick} disabled={disabled || busy}>
          {busy ? t("Ophalen…", "Fetching…") : t("Nu ophalen", "Fetch now")}
        </button>
      </p>
      {message && <p className="small">{message}</p>}
      {failure && <p className="error">{failure}</p>}
      {s && !busy && s.problems.length > 0 && (
        <details className="small">
          <summary>
            {t("Meldingen van de laatste ronde", "Messages of the last round")} ({s.problems.length})
          </summary>
          <ul>
            {s.problems.map((p, i) => (
              <li key={i}>
                <code>{p}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export function FlashStationPage() {
  const queryClient = useQueryClient();
  const index = useQuery({ queryKey: ["firmware-index"], queryFn: loadIndex, refetchInterval: false });
  const [showPre, setShowPre] = useState(false);
  const [selected, setSelected] = useState<string>("");
  const [eraseFirst, setEraseFirst] = useState(true);
  // Write errors ("Failed to write compressed data to flash") at 460800 baud on some USB-serial chips: flash slower.
  const [slow, setSlow] = useState(() => {
    try {
      return localStorage.getItem("flash.slow") === "1";
    } catch {
      return false;
    }
  });
  // A device that is still linked to a participant: does it get a new link, or does it stay the same device?
  const [picked, setPicked] = useState<"release" | "keep" | null>(null);
  const [step, setStep] = useState<Step>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const [consoleText, setConsoleText] = useState("");
  const [known, setKnown] = useState<InventoryDevice | null>(null);
  const connection = useRef<Connection | null>(null);

  const firmware = useMemo(() => sortFirmware((index.data?.firmware ?? []).filter((f) => showPre || !f.prerelease)), [index.data, showPre]);
  const chip = connection.current?.chipFamily;
  const choice = firmware.find((f) => entryKey(f) === selected) ?? null;
  // Still linked: assigned, shipped or taken in (returned) in the inventory, or activated by the app.
  const linked = known !== null && (known.state === "assigned" || known.state === "shipped" || known.state === "returned" || known.in_use !== null);
  const owner = known?.account_id ?? known?.in_use?.account_id ?? null;
  // Another kind of device gets another name, so it cannot stay the same device for the participant.
  const otherType = becomesOtherType(known?.device_type, choice?.device_type);
  const decision = picked === "keep" && otherType ? null : picked;
  const blocked = linked && decision === null;
  const addLog = (line: string) => setLog((l) => [...l.slice(-300), line]);

  if (!serialSupported()) {
    return (
      <>
        <h1>{t("Flashstation", "Flash station")}</h1>
        <p className="error" role="alert">
          {t(
            "Deze browser kan geen USB-apparaten aansturen (Web Serial). Gebruik Chrome of Edge op een laptop of desktop, via https://.",
            "This browser cannot drive USB devices (Web Serial). Use Chrome or Edge on a laptop or desktop, over https://.",
          )}
        </p>
      </>
    );
  }

  const fail = async (e: unknown) => {
    const message = e instanceof ApiError ? explain(e) : e instanceof Error ? e.message : String(e);
    const writeError = /write|flash|status/i.test(message) && !slow;
    setError(
      writeError
        ? `${message} ${t(
            'Probeer "Langzaam flashen" hieronder (115200 baud), een kortere kabel of een poort direct op de computer.',
            'Try "Flash slowly" below (115200 baud), a shorter cable or a port directly on the computer.',
          )}`
        : message,
    );
    if (connection.current) await disconnect(connection.current);
    connection.current = null;
    setStep({ kind: "idle" });
  };

  const onConnect = async () => {
    setError(null);
    setLog([]);
    setConsoleText("");
    setKnown(null);
    setPicked(null);
    setStep({ kind: "connecting" });
    try {
      const c = await connect(addLog, slow ? SAFE_FLASH_BAUD : FLASH_BAUD);
      connection.current = c;
      try {
        setKnown(await api.inventoryByMac(c.mac));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      }
      setStep({ kind: "connected" });
    } catch (e) {
      if (e instanceof DOMException && e.name === "NotFoundError") {
        setStep({ kind: "idle" }); // the user closed the port picker
        return;
      }
      await fail(e);
    }
  };

  const onFlash = async () => {
    const c = connection.current;
    if (!c || !choice) return;
    setError(null);
    try {
      setStep({ kind: "busy", what: t("Firmware ophalen en SHA-256 controleren", "Fetching firmware and checking SHA-256") });
      const { images } = await loadImages(choice, c.chipFamily);
      const what = eraseFirst ? t("Wissen en flashen", "Erasing and flashing") : t("Flashen", "Flashing");
      setStep({ kind: "busy", what, progress: 0 });
      await flash(c, images, eraseFirst, (p) => setStep({ kind: "busy", what, progress: p }));
      addLog(t("Geschreven en gecontroleerd (MD5 per deel).", "Written and verified (MD5 per part)."));
      setStep({ kind: "busy", what: t("Herstarten en wachten op de QR-code in de console", "Restarting and waiting for the QR code in the console") });
      const provisioning = await resetAndWatch(c, setConsoleText, findProvisioning);
      const name = provisioning && nameMatchesMac(provisioning.name, c.mac) ? provisioning.name : "";
      if (provisioning && !name)
        addLog(t(`Naam ${provisioning.name} past niet bij MAC ${c.mac}; niet geregistreerd als naam.`, `Name ${provisioning.name} does not match MAC ${c.mac}; not registered as name.`));
      const keep = linked && decision === "keep";
      // Back to the same participant: the device row of that participant must get the new activation secret, or the
      // device's activation gives 403 after a full erase (20-11).
      const secret = keep && name && provisioning ? provisioning.pop : undefined;
      if (keep && !secret)
        addLog(
          t(
            "Let op: geen QR-code gezien, dus het nieuwe activeringsgeheim is niet doorgegeven. Na volledig wissen lukt koppelen bij dezelfde deelnemer dan niet (403): flash nog eens en kies \"Opnieuw koppelen als nieuw apparaat\".",
            "Note: no QR code seen, so the new activation secret was not passed on. After a full erase, connecting for the same participant then fails (403): flash once more and choose \"Connect again as a new device\".",
          ),
        );
      const device = await api.recordFlash({
        mac: c.mac,
        chip: c.chipFamily,
        device_type: choice.device_type,
        name,
        firmware: choice.repo,
        firmware_version: `${choice.tag} ${choice.variant}`,
        release: linked && decision === "release",
        keep_account: keep,
        activation_secret: secret,
      });
      if (secret) addLog(t("Nieuw activeringsgeheim doorgegeven aan de server: de deelnemer koppelt opnieuw met de app.", "New activation secret passed to the server: the participant connects again with the app."));
      connection.current = null; // resetAndWatch closed the port
      setKnown(device);
      queryClient.invalidateQueries({ queryKey: ["inventory"] });
      setStep({ kind: "done", device, provisioning });
    } catch (e) {
      await fail(e);
    }
  };

  const onEraseOnly = async () => {
    const c = connection.current;
    if (!c) return;
    setError(null);
    try {
      setStep({ kind: "busy", what: t("Volledig wissen", "Full erase") });
      await eraseAll(c);
      addLog(t("Flash gewist.", "Flash erased."));
      await disconnect(c);
      connection.current = null;
      let device: InventoryDevice | null = null;
      if (known && known.state !== "erased") {
        // The device is here: a shipped or assigned device is taken in first.
        if (linked && (known.state === "shipped" || known.state === "assigned")) {
          device = await api.inventoryEvent(known.id, { event: "return", details: "ingenomen op het flashstation" });
        }
        if (linked && decision === "release") {
          device = await api.inventoryEvent(known.id, { event: "release", details: `vrijgegeven op het flashstation; was van deelnemer ${owner ?? "?"}` });
        }
        // Repair for the same participant: keep the account (erased would drop it).
        if (!(linked && decision === "keep")) {
          device = await api.inventoryEvent(known.id, { event: "erase", details: "volledig gewist op het flashstation" });
        }
        queryClient.invalidateQueries({ queryKey: ["inventory"] });
      }
      setStep({ kind: "erased", device });
    } catch (e) {
      await fail(e);
    }
  };

  const busy = step.kind === "busy" || step.kind === "connecting";

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t("Flashstation", "Flash station")}</h1>
          <p className="muted">
            {t(
              "Apparaat via USB aansluiten, firmware schrijven, registreren in de voorraad en een label printen.",
              "Connect a device over USB, write firmware, register it in the inventory and print a label.",
            )}
          </p>
        </div>
        <a className="button" href="#/voorraad">
          {t("Voorraad", "Inventory")}
        </a>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <section className="two-col">
        <div className="panel">
          <h2>1. Firmware</h2>
          {index.isPending && <p className="muted">{t("Firmware-index laden…", "Loading firmware index…")}</p>}
          {index.isError && <p className="error">{explain(index.error)}</p>}
          {index.data && index.data.firmware.length === 0 && (
            <p className="muted">
              {t("Nog geen firmware gespiegeld. De spiegeltaak", "No firmware mirrored yet. The mirror job")} (<code>firmware-mirror</code>){" "}
              {t("zet releases onder", "puts releases under")} <code>/firmware/</code>.
            </p>
          )}
          {index.data && index.data.firmware.length > 0 && (
            <>
              <label htmlFor="fw">Firmware</label>
              <select id="fw" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={busy}>
                <option value="">{t("Kies firmware…", "Choose firmware…")}</option>
                {firmware.map((f) => (
                  <option key={entryKey(f)} value={entryKey(f)} disabled={chip !== undefined && f.chip_family !== chip}>
                    {firmwareLabel(f.repo)} {f.tag} · {f.variant}
                    {f.prerelease ? " (pre-release)" : ""}
                  </option>
                ))}
              </select>
              <div className="checks">
                <label className="check">
                  <input type="checkbox" checked={showPre} onChange={(e) => setShowPre(e.target.checked)} /> {t("Pre-releases tonen", "Show pre-releases")}
                </label>
                <label className="check">
                  <input type="checkbox" checked={eraseFirst} onChange={(e) => setEraseFirst(e.target.checked)} /> {t("Eerst volledig wissen", "Erase fully first")}
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={slow}
                    onChange={(e) => {
                      setSlow(e.target.checked);
                      try {
                        localStorage.setItem("flash.slow", e.target.checked ? "1" : "0");
                      } catch {
                        /* not remembered */
                      }
                    }}
                  />{" "}
                  {t("Langzaam flashen (115200 baud, bij schrijffouten)", "Flash slowly (115200 baud, on write errors)")}
                </label>
              </div>
              <p className="hint">
                {t(
                  "Volledig wissen verwijdert oude wifi-gegevens en geeft het apparaat een nieuw geheim, dus ook een nieuwe QR-code.",
                  "A full erase removes old wifi details and gives the device a new secret, so also a new QR code.",
                )}
              </p>
              {choice && (
                <p className="small">
                  {t("Apparaattype", "Device type")} <code>{choice.device_type || t("onbekend", "unknown")}</code> · chip {choice.chip_family}
                </p>
              )}
            </>
          )}
          <MirrorRefresh generatedAt={index.data?.generated_at ?? 0} disabled={busy} />
        </div>

        <div className="panel">
          <h2>2. {t("Apparaat", "Device")}</h2>
          {!connection.current && step.kind !== "connecting" && (
            <>
              <p className="muted small">{t("Sluit het apparaat met een USB-datakabel aan. De browser vraagt welke poort.", "Connect the device with a USB data cable. The browser asks which port.")}</p>
              <button type="button" className="primary" onClick={onConnect} disabled={busy}>
                {t("Apparaat aansluiten", "Connect device")}
              </button>
            </>
          )}
          {step.kind === "connecting" && <p className="muted">{t("Verbinden met de bootloader…", "Connecting to the bootloader…")}</p>}
          {connection.current && (
            <dl className="facts">
              <dt>Chip</dt>
              <dd>{connection.current.description}</dd>
              <dt>MAC</dt>
              <dd className="mono">{connection.current.mac}</dd>
              <dt>{t("Voorraad", "Inventory")}</dt>
              <dd>
                {known ? (
                  <>
                    <a href={`#/voorraad/${known.id}`}>#{known.id}</a> · <span className={`pill inv-${known.state}`}>{inventoryStateLabel[known.state]}</span>{" "}
                    <span className="muted small">
                      {firmwareLabel(known.firmware)} {known.firmware_version}
                    </span>
                  </>
                ) : (
                  <span className="muted">{t("Nieuw apparaat", "New device")}</span>
                )}
              </dd>
            </dl>
          )}
          {connection.current && linked && (
            <fieldset className="warning decision">
              <legend>
                {t("Dit apparaat is nog gekoppeld aan deelnemer", "This device is still linked to participant")} {owner ?? "?"}
                {known!.in_use ? t(" (geactiveerd door de app)", " (activated by the app)") : ` (${inventoryStateLabel[known!.state].toLowerCase()})`}.{" "}
                {t("Wat gebeurt er met die koppeling?", "What happens to that link?")}
              </legend>
              <label className="check">
                <input type="radio" name="decision" checked={decision === "release"} onChange={() => setPicked("release")} />{" "}
                <strong>{t("Opnieuw koppelen als nieuw apparaat", "Connect again as a new device")}</strong>
                {t(
                  `, bij dezelfde of een andere deelnemer. De oude koppeling stopt; de oude metingen blijven bewaard bij deelnemer ${owner ?? "?"}.`,
                  `, for the same or another participant. The old link stops; the old measurements stay with participant ${owner ?? "?"}.`,
                )}
              </label>
              <label className="check">
                <input type="radio" name="decision" checked={decision === "keep"} disabled={otherType} onChange={() => setPicked("keep")} />{" "}
                <strong>{t("Zelfde apparaat houden na reparatie", "Keep the same device after repair")}</strong>
                {t(
                  `, voor deelnemer ${owner ?? "?"}. Die koppelt het daarna opnieuw met de app; in de voorraad staat het als ingenomen, klaar om terug te sturen.`,
                  `, for participant ${owner ?? "?"}. They connect it again with the app; the inventory shows it as returned, ready to send back.`,
                )}
              </label>
              {otherType && (
                <p className="small">
                  {t(
                    "Zelfde apparaat houden kan hier niet: de gekozen firmware maakt er een ander soort apparaat van, met een nieuwe naam.",
                    "Keeping the same device is not possible here: the chosen firmware makes it another kind of device, with a new name.",
                  )}
                </p>
              )}
            </fieldset>
          )}
        </div>
      </section>

      <section className="panel">
        <h2>3. {t("Flashen", "Flash")}</h2>
        {step.kind === "busy" && (
          <FlashProgress key={step.what} what={step.what} fraction={step.progress} />
        )}
        {step.kind === "connected" && (
          <div className="row">
            <button type="button" className="primary" onClick={onFlash} disabled={!choice || choice.chip_family !== chip || blocked}>
              {choice ? `Flash ${firmwareLabel(choice.repo)} ${choice.tag}` : t("Kies eerst firmware", "Choose firmware first")}
            </button>
            {known && (
              <button type="button" onClick={onEraseOnly} disabled={blocked}>
                {t("Alleen wissen (retour)", "Erase only (return)")}
              </button>
            )}
          </div>
        )}
        {step.kind === "done" && (
          <div className="label-flow">
            <p className="ok-text">
              {t("Geflasht, gecontroleerd en geregistreerd als", "Flashed, verified and registered as")}{" "}
              <a href={`#/voorraad/${step.device.id}`}>#{step.device.id}</a>.
            </p>
            {step.provisioning ? (
              <DeviceLabel device={step.device} payload={step.provisioning.payload} />
            ) : (
              <p className="warning">
                {t(
                  "De QR-code verscheen niet binnen 45 seconden in de console. Druk op de resetknop van het apparaat en sluit het opnieuw aan om het nog eens te proberen, of lees de code van het scherm van het apparaat.",
                  "The QR code did not appear in the console within 45 seconds. Press the device's reset button and connect it again to try once more, or read the code from the device's screen.",
                )}
              </p>
            )}
            <div className="row">
              {step.provisioning && (
                <button type="button" className="primary" onClick={printLabel}>
                  {t("Label printen", "Print label")}
                </button>
              )}
              <button type="button" onClick={() => setStep({ kind: "idle" })}>
                {t("Volgend apparaat", "Next device")}
              </button>
            </div>
          </div>
        )}
        {step.kind === "erased" && (
          <div className="row">
            <p className="ok-text">
              {step.device
                ? t(`Gewist en in de voorraad als gewist gemarkeerd (#${step.device.id}).`, `Erased and marked as erased in the inventory (#${step.device.id}).`)
                : t("Gewist.", "Erased.")}
            </p>
            <button type="button" onClick={() => setStep({ kind: "idle" })}>
              {t("Volgend apparaat", "Next device")}
            </button>
          </div>
        )}
        {step.kind === "idle" && <p className="muted small">{t("Kies firmware en sluit een apparaat aan.", "Choose firmware and connect a device.")}</p>}

        {(log.length > 0 || consoleText) && (
          <details className="log">
            <summary>{t("Logboek", "Log")}</summary>
            <h3 className="small">{t("Flashen", "Flashing")} (esptool)</h3>
            <LogBlock text={log.join("\n")} />
            {consoleText && (
              <>
                <h3 className="small">{t("Uitvoer van het apparaat na herstart", "Device output after restart")}</h3>
                <p className="small muted">{t("Hieruit leest het flashstation de provisioning-gegevens voor de voorraad.", "From this the flash station reads the provisioning details for the inventory.")}</p>
                <LogBlock text={consoleText.slice(-6000)} />
              </>
            )}
          </details>
        )}
      </section>
    </>
  );
}

/** A log that keeps showing its last line while it grows. */
function LogBlock({ text }: { text: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight;
  }, [text]);
  return <pre ref={ref}>{text}</pre>;
}
