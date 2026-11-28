// SPDX-License-Identifier: EUPL-1.2
import { useState, type FormEvent, type ReactNode } from "react";
import { api, explain } from "../api";
import { COCKPIT_NAME } from "../brand";
import { t } from "../preferences";

export function Login({ onLogin, preferences }: { onLogin: (token: string) => void; preferences?: ReactNode }) {
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const value = token.trim();
    if (!value) return;
    setBusy(true);
    setError(null);
    try {
      await api.overview(value); // checks the token before keeping it
      onLogin(value);
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login">
      {preferences && <div className="login-prefs">{preferences}</div>}
      <form className="panel login-panel" onSubmit={submit}>
        <h1>{COCKPIT_NAME}</h1>
        <p className="muted">
          {t(
            "Campagnes van NeedForHeat opzetten, deelnemers uitnodigen en volgen of hun data binnenkomt.",
            "Set up NeedForHeat campaigns, invite participants and follow whether their data comes in.",
          )}
        </p>
        <label htmlFor="token">{t("Beheertoken", "Admin token")}</label>
        <input
          id="token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={t("Plak het beheertoken", "Paste the admin token")}
        />
        <p className="hint">
          {t(
            "Het token blijft alleen in dit tabblad bewaard en verdwijnt als je het sluit. Een token maak je op de server met",
            "The token is kept in this tab only and is gone when you close it. Create a token on the server with",
          )}{" "}
          <code>needforheat-server-api admin create</code>.
        </p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy || !token.trim()}>
          {busy ? t("Controleren…", "Checking…") : t("Inloggen", "Log in")}
        </button>
      </form>
    </main>
  );
}
