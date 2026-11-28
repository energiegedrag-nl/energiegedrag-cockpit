// SPDX-License-Identifier: EUPL-1.2
import { afterEach, describe, expect, it } from "vitest";
import { language, locale, setLanguagePreference, systemLanguage, t } from "./preferences";

describe("preferences", () => {
  afterEach(() => {
    setLanguagePreference("nl");
  });

  it("follows the first of Dutch or English the browser asks for", () => {
    expect(systemLanguage(["nl-NL", "en-US"])).toBe("nl");
    expect(systemLanguage(["en-GB", "nl"])).toBe("en");
    expect(systemLanguage(["de-DE", "nl-BE"])).toBe("nl");
    expect(systemLanguage(["fr-FR"])).toBe("en");
    expect(systemLanguage([])).toBe("nl");
  });

  it("picks the text and locale of the chosen language", () => {
    setLanguagePreference("en");
    expect(language()).toBe("en");
    expect(t("Campagnes", "Campaigns")).toBe("Campaigns");
    expect(locale()).toBe("en-GB");
    setLanguagePreference("nl");
    expect(t("Campagnes", "Campaigns")).toBe("Campagnes");
    expect(locale()).toBe("nl-NL");
  });
});
