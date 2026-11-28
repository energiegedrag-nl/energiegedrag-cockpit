// SPDX-License-Identifier: EUPL-1.2
import { describe, expect, it } from "vitest";
import { brand, brandCss, cockpitVariables, mix } from "./brand";

function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(h.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("brand", () => {
  it("mixes colours", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#1D4FE0", "#1D4FE0", 0.3)).toBe("#1d4fe0");
  });

  it("defines every variable in light mode, and in dark mode for the computer's setting and for a chosen one", () => {
    const css = brandCss();
    Object.keys(cockpitVariables(brand.light)).forEach((k) => expect(css.match(new RegExp(`--${k}:`, "g"))).toHaveLength(3));
    expect(css).toContain(':root:not([data-theme="light"])');
    expect(css).toContain(':root[data-theme="dark"]');
  });

  (["light", "dark"] as const).forEach((mode) => {
    it(`keeps text readable in ${mode} mode (WCAG 4.5:1)`, () => {
      const v = cockpitVariables(brand[mode]);
      const pairs: [string, string][] = [
        ["fg", "bg"],
        ["fg", "panel"],
        ["muted", "bg"],
        ["muted", "panel"],
        ["muted", "missing-bg"],
        ["accent", "panel"],
        ["accent", "missing-bg"],
        ["on-primary", "primary"],
        ["ok", "ok-bg"],
        ["wait", "wait-bg"],
        ["late", "late-bg"],
        ["ok", "panel"],
        ["wait", "panel"],
        ["late", "panel"],
      ];
      const low = pairs.filter(([fg, bg]) => contrast(v[fg], v[bg]) < 4.5).map(([fg, bg]) => `${fg} on ${bg}`);
      expect(low).toEqual([]);
    });
  });
});
