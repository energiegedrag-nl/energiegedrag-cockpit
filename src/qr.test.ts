// SPDX-License-Identifier: EUPL-1.2
import QRCode from "qrcode";
import { describe, expect, it } from "vitest";
import { QUIET_ZONE, qrDrawing } from "./qr";

// As long as a real invitation link (a signed token).
const LINK = `https://energiegedrag.nl/nfh/activate?prod_token=${"eyJhbGciOiJFUzI1NiJ9-".repeat(14).slice(0, 283)}`;

describe("qrDrawing", () => {
  it("draws exactly the dark modules, inside the quiet zone", () => {
    const { size, data } = QRCode.create(LINK, { errorCorrectionLevel: "L" }).modules;
    const { modules, path } = qrDrawing(LINK, "L");
    expect(modules).toBe(size + 8);
    const drawn = new Set<string>();
    for (const [, x, y, run] of path.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
      for (let i = 0; i < Number(run); i++) drawn.add(`${Number(x) + i - QUIET_ZONE},${Number(y) - QUIET_ZONE}`);
    const dark = new Set<string>();
    data.forEach((on, i) => on && dark.add(`${i % size},${Math.floor(i / size)}`));
    expect(drawn).toEqual(dark);
  });

  it("needs fewer modules for a link with the low correction level", () => {
    expect(qrDrawing(LINK, "L").modules).toBeLessThan(qrDrawing(LINK, "M").modules);
  });
});
