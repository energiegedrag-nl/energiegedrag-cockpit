// SPDX-License-Identifier: EUPL-1.2
import { useMemo, useState } from "react";
import { qrDrawing } from "../qr";
import type { Invitation } from "../types";
import { t } from "../preferences";

/** CSS pixels per module on the screen: enough for a phone camera at arm's length, without zooming in. */
const MODULE_PX = 4;

/**
 * A QR code. Without `size` it is as large as its contents need (an invitation link is long: about 290 pixels), with
 * the low correction level, which keeps the modules large: a screen has no stains or folds. With `size` (a printed
 * label) it has that size and the medium level.
 */
export function QR({ text, size, alt = t("QR-code van de uitnodigingslink", "QR code of the invitation link") }: { text: string; size?: number; alt?: string }) {
  const { modules, path } = useMemo(() => qrDrawing(text, size ? "M" : "L"), [text, size]);
  const side = size ?? modules * MODULE_PX;
  return (
    <svg className="qr" role="img" aria-label={alt} width={side} height={side} viewBox={`0 0 ${modules} ${modules}`} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${modules}v${modules}h-${modules}z`} />
      <path fill="#000" d={path} />
    </svg>
  );
}

export function CopyButton({ text, label = t("Kopieer link", "Copy link") }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard
          .writeText(text)
          .then(() => {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          })
          .catch(() => window.prompt(t("Kopieer deze tekst:", "Copy this text:"), text));
      }}
    >
      {done ? t("Gekopieerd", "Copied") : label}
    </button>
  );
}

/** Invitation cards: link, QR code and copy button. Meant to be printed or handed out one by one. */
export function InvitationCards({ campaign, invitations }: { campaign: string; invitations: Invitation[] }) {
  const all = invitations.map((i) => `${t("Deelnemer", "Participant")} ${i.account_id}\t${i.invitation_url}`).join("\n");
  return (
    <div className="invitations">
      <div className="invitations-head">
        <p>
          <strong>
            {t(
              `${invitations.length} uitnodiging${invitations.length === 1 ? "" : "en"} gemaakt.`,
              `${invitations.length} invitation${invitations.length === 1 ? "" : "s"} created.`,
            )}
          </strong>{" "}
          {t(
            "Bewaar of verstuur de links nu: de server bewaart ze niet en toont ze niet opnieuw. Een kwijtgeraakte link vervang je met",
            "Keep or send the links now: the server does not store them and does not show them again. Replace a lost link with",
          )}{" "}
          <em>{t("Nieuwe link", "New link")}</em> {t("bij de deelnemer.", "at the participant.")}
        </p>
        <CopyButton text={all} label={t("Kopieer alle links", "Copy all links")} />
      </div>
      <ul className="cards">
        {invitations.map((i) => (
          <li key={i.account_id} className="card invitation-card">
            <QR text={i.invitation_url} />
            <div className="card-body">
              <div className="card-title">
                {t("Deelnemer", "Participant")} {i.account_id} <span className="muted small">· {campaign}</span>
              </div>
              <div className="mono small break">{i.invitation_url}</div>
              <CopyButton text={i.invitation_url} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
