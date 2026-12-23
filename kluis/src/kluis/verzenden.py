# SPDX-License-Identifier: EUPL-1.2
"""Shipping a box to a participant: settings per campaign, the address file for PostNL, and which label is whose.

Nothing here talks to PostNL. The campaign manager imports the address file in Mijn PostNL Zakelijk, buys the labels
there and gives the PDF back to the vault; vellen.py puts each label on the sheet of the right participant.
"""
from __future__ import annotations

import csv
import io
import json
import re
import secrets
import time

from .db import Database, VaultError

# Per campaign; an empty value means: use the default of the vault (STANDARD), and if that is empty too: DEFAULTS.
SETTINGS = ["organisatie", "hulp", "inhoud", "opties", "taal", "afzender", "retour", "retour_soort", "retouradres"]
# "opties": the parts ticked for this campaign, one "device type/option id" per line (box_contents.json, "options").
DEFAULTS = {"taal": "nl", "retour": "nee", "retour_soort": "antwoordnummer"}
CHOICES = {"taal": ("nl", "en"), "retour": ("ja", "nee"), "retour_soort": ("antwoordnummer", "adres")}
STANDARD = 0  # campaign number of the defaults; real campaigns start at 1

REF_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"  # no 0/O, 1/I
CSV_COLUMNS = ["Achternaam", "Straatnaam", "Huisnummer", "Toevoeging", "Postcode", "Plaats", "Land", "Jouw referentie"]
CSV_MAX = 35  # PostNL: at most 35 characters in a field


# ---- settings --------------------------------------------------------------------------------------------------------

def own_settings(d: Database, campaign: int) -> dict:
    saved = json.loads(d.meta(f"verzending:{campaign}", "{}"))
    return {k: saved.get(k, "") for k in SETTINGS}


def settings(d: Database, campaign: int) -> dict:
    """What applies to this campaign: its own value, else the default of the vault, else the built-in default."""
    own, standard = own_settings(d, campaign), own_settings(d, STANDARD)
    return {k: own[k] or standard[k] or DEFAULTS.get(k, "") for k in SETTINGS}


def save_settings(d: Database, campaign: int, values: dict) -> None:
    clean = {k: "\n".join(line.strip() for line in str(values.get(k) or "").strip().splitlines()) for k in SETTINGS}
    for k, allowed in CHOICES.items():
        if clean[k] and clean[k] not in allowed:
            raise VaultError(f"onbekende keuze voor {k}: {clean[k]}")
    d.set_meta(f"verzending:{campaign}", json.dumps(clean, ensure_ascii=False))
    d.log(None, "verzendinstellingen gewijzigd", f"campagne {campaign}" if campaign else "standaard")


# ---- what is in the box ----------------------------------------------------------------------------------------------

def box(devices: list[dict], language: str, options: str = "") -> list[tuple[str, list[str]]]:
    """Per device type of the campaign a heading and its parts, in the language of the sheet.

    `devices`: {"type", "aantal", "namen": {"nl-NL": …}, "inhoud": {"nl-NL": [...]} or None}, as the manual server gives
    them (display_names.json and box_contents.json). `options`: the setting "opties". Without a description only the name; the screen warns about that.
    """
    def pick(texts: dict | None):
        return next((v for k, v in (texts or {}).items() if k.split("-")[0] == language and v), None)

    chosen = set(options.splitlines())
    out = []
    for dev in devices:
        name = str(pick(dev["namen"]) or dev["type"])
        parts = pick(dev["inhoud"])
        if dev["inhoud"] and not parts:
            raise VaultError(f"de inhoud bij {name} is niet beschreven in de taal van het vel ({language})")
        extra = [o for o in (dev["inhoud"] or {}).get("options", []) if f"{dev['type']}/{o['id']}" in chosen]
        for o in extra:
            text = pick({k: v for k, v in o.items() if k != "id"})
            if not text:
                raise VaultError(f"de optie {o['id']} bij {name} is niet beschreven in de taal van het vel ({language})")
            parts = [*parts, text]
        name = name[:1].upper() + name[1:]
        if dev["aantal"] > 1:
            name = f"{dev['aantal']} × {name}" + ({"nl": ", elk met", "en": ", each with"}[language] if parts else "")
        out.append((name, [str(p) for p in parts or []]))
    return out


# ---- shipments -------------------------------------------------------------------------------------------------------

def shipment(d: Database, pid: int) -> dict:
    return json.loads(d.meta(f"zending:{pid}", "{}"))


def reference(d: Database, pid: int) -> str:
    """A random reference for the outside of the box. Never the account number: that would link name and measurements."""
    s = shipment(d, pid)
    if not s.get("kenmerk"):
        s["kenmerk"] = "".join(secrets.choice(REF_ALPHABET) for _ in range(8))
        d.set_meta(f"zending:{pid}", json.dumps(s))
    return s["kenmerk"]


def record_sheet(d: Database, pid: int, details: str, now: int | None = None) -> None:
    now = now or int(time.time())
    s = shipment(d, pid)
    s["vel_op"] = now
    d.set_meta(f"zending:{pid}", json.dumps(s))
    d.log(pid, "verzendvel gemaakt", details, now=now)


# ---- addresses -------------------------------------------------------------------------------------------------------

def split_address(text: str) -> tuple[str, str, str]:
    """'Testlaan 8 B' -> ('Testlaan', '8', 'B'). Refuses what it cannot split with certainty, instead of guessing."""
    text = " ".join(text.split())
    if "," in text:  # the way out for 'Plein 1940, 12'
        street, rest = (part.strip() for part in text.split(",", 1))
    else:
        numbers = list(re.finditer(r"(?<=\s)\d{1,5}(?=$|[\s/-]|[A-Za-z]{1,2}(?:$|[\s/-]))", text))
        if len(numbers) != 1:
            why = "geen huisnummer gevonden" if not numbers else "niet duidelijk wat het huisnummer is"
            raise VaultError(f"{why} in het adres; zet een komma voor het huisnummer")
        street, rest = text[: numbers[0].start()].strip(), text[numbers[0].start():]
    m = re.fullmatch(r"(\d{1,5})(?:[\s/-]*([A-Za-z0-9][A-Za-z0-9 /-]*))?", rest)
    if not street or not m:
        raise VaultError("geen huisnummer gevonden in het adres; zet een komma voor het huisnummer")
    return street, m[1], (m[2] or "").strip()


def postcode(text: str) -> str:
    m = re.fullmatch(r"\s*([1-9]\d{3})\s*([A-Za-z]{2})\s*", text)
    if not m:
        raise VaultError("geen geldige Nederlandse postcode")
    return f"{m[1]} {m[2].upper()}"


def address(p: dict) -> dict:
    """The checked address of a participant, in parts."""
    if not p["naam"]:
        raise VaultError("geen naam")
    if not p["adres"] or not p["plaats"]:
        raise VaultError("adres of plaats ontbreekt")
    street, number, addition = split_address(p["adres"])
    return {"naam": p["naam"], "straat": street, "nummer": number, "toevoeging": addition,
            "postcode": postcode(p["postcode"]), "plaats": p["plaats"]}


def postnl_csv(d: Database, pids: list[int]) -> dict:
    """The import file ('Alleen ontvangers') and, per participant left out, the reason. No e-mail address or phone number."""
    out = io.StringIO()
    w = csv.writer(out, delimiter=";", lineterminator="\r\n")
    w.writerow(CSV_COLUMNS)
    errors, count = [], 0
    for pid in pids:
        p = d.participant(pid)
        try:
            a = address(p)
            row = [a["naam"], a["straat"], a["nummer"], a["toevoeging"], a["postcode"], a["plaats"], "NL", reference(d, pid)]
            for column, value in zip(CSV_COLUMNS, row):
                if len(value) > CSV_MAX:
                    raise VaultError(f"{column.lower()} is langer dan {CSV_MAX} tekens")
                if ";" in value:
                    raise VaultError(f"{column.lower()} bevat een puntkomma")
                if value[:1] in ("=", "+", "-", "@"):  # a spreadsheet would run this as a formula
                    raise VaultError(f"{column.lower()} begint met een vreemd teken")
        except VaultError as e:
            errors.append({"id": pid, "naam": p["naam"], "fout": str(e)})
            continue
        w.writerow(row)
        count += 1
    return {"tekst": "\ufeff" + out.getvalue(), "aantal": count, "fouten": errors}


# ---- which label belongs to whom -------------------------------------------------------------------------------------

def _address_on_label(a: dict, text: str) -> bool:
    if a["postcode"].replace(" ", "") not in re.sub(r"\s+", "", text).upper():
        return False
    street = r"\s+".join(re.escape(w) for w in a["straat"].upper().split())
    addition = r"[\s/-]*" + re.escape(a["toevoeging"].upper()) if a["toevoeging"] else ""
    # The line must end after the number: house number 8 may not match a label for 8 B or 81.
    return re.search(rf"(?m)\b{street}\s+{a['nummer']}{addition}[^\S\n]*$", text.upper()) is not None


def match_labels(d: Database, texts: list[str], pids: list[int]) -> list[dict]:
    """Per label page the participant it is for, by reference or else by address; None if that is not certain."""
    people = [d.participant(pid) for pid in pids]
    addresses = {}
    for p in people:
        try:
            addresses[p["id"]] = address(p)
        except VaultError:
            pass
    out = []
    for page, text in enumerate(texts):
        flat = re.sub(r"\s+", "", text).upper()
        found = [p["id"] for p in people if (ref := shipment(d, p["id"]).get("kenmerk")) and ref in flat]
        how = "kenmerk"
        if not found:
            found, how = [pid for pid, a in addresses.items() if _address_on_label(a, text)], "adres"
        certain = len(found) == 1
        out.append({"pagina": page, "deelnemer_id": found[0] if certain else None, "hoe": how if certain else ""})
    pids_found = [row["deelnemer_id"] for row in out]
    for row in out:  # two labels for one person: let the campaign manager choose
        if row["deelnemer_id"] is not None and pids_found.count(row["deelnemer_id"]) > 1:
            row.update(deelnemer_id=None, hoe="")
    return out
