// SPDX-License-Identifier: EUPL-1.2
// Language and light or dark mode of the Cockpit, as in the app: follow the computer (default), or a fixed choice,
// kept in this browser (localStorage). Texts are written in place as t("Nederlands", "English").

export type Language = "nl" | "en";
export type LanguagePreference = "system" | Language;
export type ThemePreference = "system" | "light" | "dark";

const LANGUAGE_KEY = "cockpit.language";
const THEME_KEY = "cockpit.theme";

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function store(key: string, value: string): void {
  try {
    if (value === "system") localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
}

function browserLanguages(): readonly string[] {
  if (typeof navigator === "undefined") return [];
  return navigator.languages?.length ? navigator.languages : navigator.language ? [navigator.language] : [];
}

/** The computer's language: the first of Dutch or English the browser asks for; English for other languages. */
export function systemLanguage(languages: readonly string[] = browserLanguages()): Language {
  if (languages.length === 0) return "nl";
  const first = languages.find((l) => /^(nl|en)\b/i.test(l));
  return first && /^nl/i.test(first) ? "nl" : "en";
}

let languagePreference: LanguagePreference = (["nl", "en"] as const).find((l) => l === stored(LANGUAGE_KEY)) ?? "system";
let current: Language = languagePreference === "system" ? systemLanguage() : languagePreference;

export function getLanguagePreference(): LanguagePreference {
  return languagePreference;
}

/** The language in use. */
export function language(): Language {
  return current;
}

export function setLanguagePreference(preference: LanguagePreference): Language {
  languagePreference = preference;
  current = preference === "system" ? systemLanguage() : preference;
  store(LANGUAGE_KEY, preference);
  if (typeof document !== "undefined") document.documentElement.lang = current;
  return current;
}

/** The text in the language in use. */
export function t(nl: string, en: string): string {
  return current === "en" ? en : nl;
}

/** Locale for dates and numbers. */
export function locale(): string {
  return current === "en" ? "en-GB" : "nl-NL";
}

let themePreference: ThemePreference = (["light", "dark"] as const).find((m) => m === stored(THEME_KEY)) ?? "system";

export function getThemePreference(): ThemePreference {
  return themePreference;
}

/** Light, dark or the computer's mode: data-theme on <html>, which the brand's style sheet reads (brand.ts). */
export function setThemePreference(preference: ThemePreference): void {
  themePreference = preference;
  store(THEME_KEY, preference);
  applyPreferences();
}

/** Puts the stored choices on the page; call once, before the first render. */
export function applyPreferences(): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (themePreference === "system") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", themePreference);
  root.lang = current;
}
