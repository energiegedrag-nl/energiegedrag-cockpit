// SPDX-License-Identifier: EUPL-1.2
// The deployment's brand, from brand.json: the same file as apps/expo/brand.json in needforheat-gearup-app
// and brand.json in needforheat-manuals (copy it, see README "Your own brand"). This module turns it into the
// CSS variables that styles.css uses, for light and dark mode, and the Cockpit's name.
import brandFile from "../brand.json";

export type Palette = Record<string, string>;
type Brand = { name: string; font: string; brand: Palette; light: Palette; dark: Palette };

const brand = brandFile as Brand;

/** "Energiegedrag Cockpit": the brand name, as in the app. */
export const COCKPIT_NAME = `${brand.name} Cockpit`;

function rgb(hex: string): number[] {
  const h = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** `share` of colour a, the rest b, as #rrggbb. */
export function mix(a: string, b: string, share: number): string {
  const [ca, cb] = [rgb(a), rgb(b)];
  return "#" + ca.map((x, i) => Math.round(x * share + cb[i] * (1 - share)).toString(16).padStart(2, "0")).join("");
}

/**
 * The Cockpit's variables for one mode. State colours (on time, waiting, late) are the app's success, warning and
 * error, pulled 30% towards the text colour so that small labels stay readable on their 14% wash.
 */
export function cockpitVariables(p: Palette): Record<string, string> {
  const state = (c: string) => mix(c, p.text, 0.7);
  const wash = (c: string) => mix(c, p.surface, 0.14);
  return {
    bg: p.background,
    panel: p.surface,
    fg: p.text,
    muted: p.textMuted,
    line: p.border,
    accent: p.tint,
    primary: p.primary,
    "on-primary": p.onPrimary,
    ok: state(p.success),
    "ok-bg": wash(p.success),
    wait: state(p.warning),
    "wait-bg": wash(p.warning),
    late: state(p.error),
    "late-bg": wash(p.error),
    missing: p.textMuted,
    "missing-bg": p.surfaceAlt,
  };
}

export function brandCss(): string {
  const vars = (v: Record<string, string>, indent: string) =>
    Object.entries(v)
      .map(([k, c]) => `${indent}--${k}: ${c};`)
      .join("\n");
  const fixed = Object.fromEntries(Object.entries(brand.brand).map(([k, c]) => [`brand-${k}`, c]));
  return [
    ":root {",
    `  --font: "${brand.font}", system-ui, -apple-system, "Segoe UI", sans-serif;`,
    vars(fixed, "  "),
    vars(cockpitVariables(brand.light), "  "),
    "  color-scheme: light;",
    "}",
    // The computer's mode, unless the researcher chose light or dark (data-theme on <html>, preferences.ts).
    "@media (prefers-color-scheme: dark) {",
    '  :root:not([data-theme="light"]) {',
    vars(cockpitVariables(brand.dark), "    "),
    "    color-scheme: dark;",
    "  }",
    "}",
    ':root[data-theme="dark"] {',
    vars(cockpitVariables(brand.dark), "  "),
    "  color-scheme: dark;",
    "}",
  ].join("\n");
}

/** Puts the brand's variables in the page and its name in the title; call once, before the first render. */
export function applyBrand(): void {
  // A constructed stylesheet, not a <style> element: the Content-Security-Policy (style-src 'self',
  // deploy/nginx.conf.template) blocks inline <style>, which left the Cockpit without colours and font (Times,
  // white). Stylesheets built through the CSSOM are not subject to style-src.
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(brandCss());
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  document.title = COCKPIT_NAME;
}

export { brand };
