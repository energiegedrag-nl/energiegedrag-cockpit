// SPDX-License-Identifier: EUPL-1.2
import { useState } from "react";
import {
  getLanguagePreference,
  getThemePreference,
  setLanguagePreference,
  setThemePreference,
  t,
  type Language,
  type LanguagePreference,
  type ThemePreference,
} from "../preferences";

/**
 * Light or dark and language, as in the app: follow the computer (default), or a fixed choice kept in this browser.
 * `onLanguage` lets the caller draw the page again in the new language.
 */
export function Preferences({ onLanguage }: { onLanguage: (language: Language) => void }) {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference());
  const [lang, setLang] = useState<LanguagePreference>(getLanguagePreference());

  return (
    <div className="prefs">
      <select
        aria-label={t("Licht of donker", "Light or dark")}
        title={t("Licht of donker", "Light or dark")}
        value={theme}
        onChange={(e) => {
          const next = e.target.value as ThemePreference;
          setThemePreference(next);
          setTheme(next);
        }}
      >
        <option value="system">{t("Thema: systeem", "Theme: system")}</option>
        <option value="light">{t("Licht", "Light")}</option>
        <option value="dark">{t("Donker", "Dark")}</option>
      </select>
      <select
        aria-label={t("Taal", "Language")}
        title={t("Taal", "Language")}
        value={lang}
        onChange={(e) => {
          const next = e.target.value as LanguagePreference;
          setLang(next);
          onLanguage(setLanguagePreference(next));
        }}
      >
        <option value="system">{t("Taal: systeem", "Language: system")}</option>
        <option value="nl" lang="nl">
          Nederlands
        </option>
        <option value="en" lang="en">
          English
        </option>
      </select>
    </div>
  );
}
