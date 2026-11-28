// SPDX-License-Identifier: EUPL-1.2
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getToken } from "../api";
import { formatDateTime } from "../format";
import { describeVersion, loadManualsStatus, reloadManuals } from "../manuals";

/**
 * Which version of the manuals the app gets, and "Nu bijwerken" after a change was merged in needforheat-manuals.
 * The app keeps names of data sources up to a day; the manual pages themselves are fetched fresh.
 */
export function ManualsPanel() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const status = useQuery({
    queryKey: ["manuals-status"],
    queryFn: () => loadManualsStatus(getToken()),
    retry: false,
    refetchInterval: false,
  });

  async function onClick() {
    setBusy(true);
    setMessage(null);
    setFailure(null);
    try {
      const s = await reloadManuals(getToken());
      queryClient.setQueryData(["manuals-status"], s);
      setMessage(`Bijgewerkt naar ${describeVersion(s)}.`);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const s = status.data;
  return (
    <div className="panel">
      <h2>Handleidingen</h2>
      {status.isError ? (
        <p className="warning">{status.error instanceof Error ? status.error.message : String(status.error)}</p>
      ) : s ? (
        <p>
          Versie <span className="mono">{describeVersion(s)}</span>, opgehaald {formatDateTime(Date.parse(s.loaded_at) / 1000)}.
        </p>
      ) : (
        <p className="muted">Laden…</p>
      )}
      <p className="hint">
        Na een wijziging in needforheat-manuals (namen, uitleg, FAQ, privacy): haal de handleidingen hier opnieuw op. Namen van
        databronnen ziet een deelnemer binnen een dag in de app.
      </p>
      <button type="button" onClick={onClick} disabled={busy}>
        {busy ? "Bijwerken…" : "Nu bijwerken"}
      </button>
      {message && <p className="ok-text">{message}</p>}
      {failure && (
        <p className="error" role="alert">
          {failure}
        </p>
      )}
    </div>
  );
}
