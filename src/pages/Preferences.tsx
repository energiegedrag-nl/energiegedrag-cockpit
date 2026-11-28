// SPDX-License-Identifier: EUPL-1.2
import { useState } from "react";
import {
  getLanguagePreference,
  getThemePreference,
  language,
  setLanguagePreference,
  setThemePreference,
  t,
  type Language,
  type LanguagePreference,
  type ThemePreference,
} from "../preferences";

const LANGUAGE_NAMES: Record<Language, string> = { nl: "Nederlands", en: "English" };

/** Flag of the language in use: the Dutch flag for Dutch, the Union Jack for English (dates are en-GB). */
function Flag({ lang }: { lang: Language }) {
  return (
    <svg className="flag" viewBox="0 0 60 30" width="24" height="12" aria-hidden="true">
      {lang === "nl" ? (
        <>
          <rect width="60" height="10" fill="#AE1C28" />
          <rect y="10" width="60" height="10" fill="#FFFFFF" />
          <rect y="20" width="60" height="10" fill="#21468B" />
        </>
      ) : (
        <>
          <clipPath id="flag-uk-cross">
            <path d="M30,15 h30 v15 z v15 h-30 z h-30 v-15 z v-15 h30 z" />
          </clipPath>
          <rect width="60" height="30" fill="#012169" />
          <path d="M0,0 L60,30 M60,0 L0,30" stroke="#FFFFFF" strokeWidth="6" />
          <path d="M0,0 L60,30 M60,0 L0,30" clipPath="url(#flag-uk-cross)" stroke="#C8102E" strokeWidth="4" />
          <path d="M30,0 v30 M0,15 h60" stroke="#FFFFFF" strokeWidth="10" />
          <path d="M30,0 v30 M0,15 h60" stroke="#C8102E" strokeWidth="6" />
        </>
      )}
    </svg>
  );
}

/**
 * Light or dark and language, as in the app: follow the computer (default), or a fixed choice kept in this browser.
 * The flag shows the language in use, also when following the computer ("Systeem (Nederlands)").
 * `onLanguage` and `onTheme` let the caller draw the page again (texts, and links that carry the theme).
 */
export function Preferences({ onLanguage, onTheme }: { onLanguage: (language: Language) => void; onTheme?: (theme: ThemePreference) => void }) {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference());
  const [lang, setLang] = useState<LanguagePreference>(getLanguagePreference());
  const inUse = language();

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
          onTheme?.(next);
        }}
      >
        <option value="system">{t("Thema: systeem", "Theme: system")}</option>
        <option value="light">{t("Licht", "Light")}</option>
        <option value="dark">{t("Donker", "Dark")}</option>
      </select>
      <span className="lang-pref" title={lang === "system" ? t(`Taal volgt het systeem: ${LANGUAGE_NAMES[inUse]}`, `Language follows the system: ${LANGUAGE_NAMES[inUse]}`) : LANGUAGE_NAMES[inUse]}>
        <Flag lang={inUse} />
        <select
          aria-label={t("Taal", "Language")}
          value={lang}
          onChange={(e) => {
            const next = e.target.value as LanguagePreference;
            setLang(next);
            onLanguage(setLanguagePreference(next));
          }}
        >
          <option value="system">{t(`Systeem (${LANGUAGE_NAMES[inUse]})`, `System (${LANGUAGE_NAMES[inUse]})`)}</option>
          <option value="nl" lang="nl">
            Nederlands
          </option>
          <option value="en" lang="en">
            English
          </option>
        </select>
      </span>
    </div>
  );
}
