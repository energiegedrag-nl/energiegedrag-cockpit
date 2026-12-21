// SPDX-License-Identifier: EUPL-1.2
import QRCode from "qrcode";

/** White modules around the code: the QR standard asks for four. */
export const QUIET_ZONE = 4;

export type QrDrawing = { modules: number; path: string };

/**
 * A QR code as an SVG path in module units, quiet zone included. Vector, so every module has the same size and stays
 * sharp on any screen and on paper; a small bitmap of a long link gave modules of less than two, unequal pixels.
 */
export function qrDrawing(text: string, errorCorrectionLevel: "L" | "M"): QrDrawing {
  const { size, data } = QRCode.create(text, { errorCorrectionLevel }).modules;
  let path = "";
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (!data[y * size + x]) continue;
      let run = 1;
      while (x + run < size && data[y * size + x + run]) run++;
      path += `M${x + QUIET_ZONE} ${y + QUIET_ZONE}h${run}v1h-${run}z`;
      x += run;
    }
  }
  return { modules: size + 2 * QUIET_ZONE, path };
}
