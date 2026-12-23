# SPDX-License-Identifier: EUPL-1.2
"""Shipping: addresses, the file for PostNL, whose label is whose, and the sheets themselves."""
import base64
import io
import json

import pytest
from pypdf import PdfReader, PdfWriter
from test_web import call, web  # noqa: F401  (fixture)

from kluis import vellen, verzenden
from kluis.db import Database, VaultError

MM = 72 / 25.4
URL = "https://example.org/uitnodiging/abc123"
DEVICES = [
    {"type": "lrm", "aantal": 1, "namen": {"nl-NL": "woonkamermodule", "en-US": "living room module"}, "inhoud": {"nl-NL": ["module", "sensor"], "en-US": ["module", "sensor"]}},
    {"type": "p1", "aantal": 2, "namen": {"nl-NL": "slimmemetermodule", "en-US": "smart meter module"}, "inhoud": {"nl-NL": ["module", "P1-kabel"], "en-US": ["module", "P1 cable"]}},
]


@pytest.fixture()
def d():
    d = Database.new(["age1x"])
    people = [("Anna Één", "Testlaan 8", "1234ab"), ("Bert", "Testlaan 8 B", "1234 AB"), ("Cor", "Plein 1940, 12", "4321 ZZ"), ("Dik", "Testlaan 8", "1234 AB")]
    for i, (naam, adres, pc) in enumerate(people, 1):
        pid = d.add({"naam": naam, "email": f"p{i}@example.org", "adres": adres, "postcode": pc, "plaats": "Testdorp"})
        d.record_invitation(pid, 2, 9000 + i, URL + str(i))
    return d


def label_pdf(texts, size=(148, 105), rotate=0):
    """Labels as PostNL could deliver them: one per page."""
    w = PdfWriter()
    for text in texts:
        s = vellen.Sheet()
        y = vellen.PAGE_H - size[1] + 5
        for line in text.split("\n"):
            y = s.text(5, y, line)
        s.add_to(w)
        page = w.pages[-1]
        page.mediabox.upper_right = (size[0] * MM, size[1] * MM)
        if rotate:
            page.rotate(rotate)
    return vellen.finish(w)


@pytest.mark.parametrize("text, parts", [
    ("Testlaan 8", ("Testlaan", "8", "")), ("Testlaan 8 B", ("Testlaan", "8", "B")), ("Testlaan 8b", ("Testlaan", "8", "b")),
    ("Testlaan 8-2", ("Testlaan", "8", "2")), ("1e Proefstraat 15", ("1e Proefstraat", "15", "")),
    ("Plein 1940, 12 A", ("Plein 1940", "12", "A")), ("Testlaan 8 bis", ("Testlaan", "8", "bis")),
])
def test_split_address(text, parts):
    assert verzenden.split_address(text) == parts


@pytest.mark.parametrize("text", ["Testlaan", "Plein 1940 12", "", "12", "Testlaan, boven"])
def test_split_address_does_not_guess(text):
    with pytest.raises(VaultError):
        verzenden.split_address(text)


def test_settings_fall_back(d):
    assert verzenden.settings(d, 2)["retour"] == "nee"  # no return label unless asked for
    verzenden.save_settings(d, 0, {"retouradres": "Org\nAntwoordnummer 1\n1234 AB  X", "hulp": "a@example.org", "retour": "ja"})
    verzenden.save_settings(d, 2, {"hulp": "b@example.org", "retour": "nee"})
    s = verzenden.settings(d, 2)
    assert s["hulp"] == "b@example.org" and s["retouradres"].startswith("Org") and s["retour"] == "nee"
    assert verzenden.settings(d, 3)["retour"] == "ja"
    with pytest.raises(VaultError):
        verzenden.save_settings(d, 2, {"taal": "fr"})


def test_postnl_csv(d):
    bad = d.add({"naam": "Geen adres", "email": "x@example.org"})
    r = verzenden.postnl_csv(d, [1, 2, 3, bad])
    rows = [line.split(";") for line in r["tekst"].lstrip("\ufeff").splitlines()]
    assert rows[0] == verzenden.CSV_COLUMNS and r["aantal"] == 3
    assert rows[2][:7] == ["Bert", "Testlaan", "8", "B", "1234 AB", "Testdorp", "NL"]
    assert [f["id"] for f in r["fouten"]] == [bad]
    # PostNL gets no e-mail address, account number or invitation link
    assert "@" not in r["tekst"] and "900" not in r["tekst"] and "example.org" not in r["tekst"]
    assert verzenden.reference(d, 1) == rows[1][7]  # stays the same


def test_match_labels(d):
    ref = verzenden.reference(d, 4)
    texts = [f"Dik\nTestlaan 8\n1234 AB Testdorp\n{ref}", "Bert\nTestlaan 8 B\n1234 AB TESTDORP", "Anna\nTestlaan 8\n1234 AB Testdorp", "", "Cor\nPlein 1940 12\n4321ZZ"]
    m = verzenden.match_labels(d, texts, [1, 2, 3, 4])
    # page 2 fits Anna and Dik (same address): not certain, so not assigned
    assert [x["deelnemer_id"] for x in m] == [4, 2, None, None, 3] and m[0]["hoe"] == "kenmerk"
    assert [x["deelnemer_id"] for x in verzenden.match_labels(d, [texts[1], texts[1]], [2])] == [None, None]


@pytest.mark.parametrize("size, rotate", [((148, 105), 0), ((105, 148), 0), ((148, 105), 90), ((150, 100), 0)])
def test_label_is_placed_unscaled_on_the_sticker(size, rotate):
    w = PdfWriter()
    page = vellen.read_labels(label_pdf(["LABELTEKST"], size, rotate))[0]
    assert float(page.mediabox.width) == pytest.approx(max(size) * MM) and float(page.mediabox.height) == pytest.approx(min(size) * MM)
    vellen.Sheet().add_to(w, page)
    spots = []

    def visit(text, cm, tm, font, size):
        if "LABEL" in text:
            spots.append((tm[4] * cm[0] + tm[5] * cm[2] + cm[4], tm[4] * cm[1] + tm[5] * cm[3] + cm[5], abs(cm[0] * cm[3] - cm[1] * cm[2])))

    PdfReader(io.BytesIO(vellen.finish(w))).pages[0].extract_text(visitor_text=visit)
    x, y, scale = spots[0]
    assert scale == pytest.approx(1)
    assert 8 * MM < x < 162 * MM and 8 * MM < y < 112 * MM


def test_wrong_label_files():
    with pytest.raises(VaultError, match="A6"):
        vellen.read_labels(label_pdf(["x"], (210, 297)))
    with pytest.raises(VaultError, match="PDF"):
        vellen.read_labels(b"geen pdf")


def test_sheets(web):  # noqa: F811
    call(web, "sleutel_maken")
    call(web, "kluis_nieuw")
    ids = [call(web, "toevoegen", velden={"naam": f"Persoon {c}", "email": f"{c}@example.org", "adres": f"Testlaan {n}", "postcode": "1234 AB", "plaats": "Testdorp"})["id"]
           for n, c in ((1, "a"), (2, "b"))]
    call(web, "uitnodigingen_vastleggen", campagne_id=2, uitnodigingen=[{"deelnemer_id": i, "account_id": 9000 + i, "url": URL} for i in ids])
    call(web, "verzendinstellingen_opslaan", campagne_id=0, velden={
        "organisatie": "Stichting Voorbeeld", "inhoud": "dopsleutel", "hulp": "hulp@example.org", "retouradres": "Stichting Voorbeeld\nAntwoordnummer 5\n4321 ZZ  DORP"})
    assert [z["fout"] for z in call(web, "zendingen")] == ["", ""]

    def make(labels):
        r = call(web, "vellen_maken", ids=ids, campagne_id=2, campagne="Proef", labels=labels, apparaten=DEVICES)
        return r, [p.extract_text() for p in PdfReader(io.BytesIO(base64.b64decode(r["bestand"]))).pages]

    def error(**kw):
        return json.loads(web.call("vellen_maken", json.dumps({"ids": ids, "campagne_id": 2, "campagne": "P", "labels": {}, "apparaten": DEVICES} | kw)))["error"]

    # an error leaves no trace of sheets that were never made
    assert "geldige uitnodiging" in error(campagne_id=3)
    assert [z["vel_op"] for z in call(web, "zendingen")] == [None, None]
    # standard: one sheet each, no return label, no account number
    r, text = make({})
    assert r["paginas"] == 2 and "Welkom bij Proef" in text[0] and "Testlaan 1" in text[0] and "Testlaan 2" in text[1]
    assert all(x in text[0] for x in ("Woonkamermodule", "sensor", "2 × Slimmemetermodule, elk met", "P1-kabel", "Verder", "dopsleutel"))
    assert "Retour" not in text[0] and "9001" not in text[0]
    assert all(z["vel_op"] for z in call(web, "zendingen"))
    # with the labels of PostNL, in another order than the participants
    pdf = base64.b64encode(label_pdf(["PNL-B\nTestlaan 2\n1234 AB", "PNL-A\nTestlaan 1\n1234 AB"])).decode()
    m = call(web, "labels_lezen", bestand=pdf, ids=ids)
    r, text = make({str(x["deelnemer_id"]): x["pagina"] for x in m})
    assert "PNL-A" in text[0] and "PNL-B" in text[1] and "PNL-B" not in text[0]
    assert "twee deelnemers" in error(labels={str(ids[0]): 0, str(ids[1]): 0})
    # with a return label: a second sheet each
    call(web, "verzendinstellingen_opslaan", campagne_id=2, velden={"retour": "ja", "taal": "en"})
    r, text = make({})
    assert r["paginas"] == 4 and "Welcome to Proef" in text[0] and "Living room module" in text[0] and "P1 cable" in text[0] and "Antwoordnummer 5" in text[1]
    call(web, "verzendinstellingen_opslaan", campagne_id=2, velden={"retour": "ja", "retouradres": "Straat 1\n1234 AB X"})
    assert "antwoordnummer" in error()
    call(web, "verzendinstellingen_opslaan", campagne_id=2, velden={"inhoud": "regel\n" * 30})
    assert "past niet" in error()


def test_box():
    assert verzenden.box(DEVICES, "nl")[0] == ("Woonkamermodule", ["module", "sensor"])
    unknown = {"type": "nieuw-ding", "aantal": 2, "namen": {}, "inhoud": None}
    assert verzenden.box([unknown], "en") == [("2 × Nieuw-ding", [])]  # only the name; the screen warns
    with pytest.raises(VaultError, match="taal"):
        verzenden.box([DEVICES[0] | {"inhoud": {"nl-NL": ["module"]}}], "en")


def test_options():
    dev = DEVICES[1] | {"aantal": 1, "inhoud": DEVICES[1]["inhoud"] | {"options": [{"id": "usb", "nl-NL": "adapter", "en-US": "adapter"}, {"id": "bb", "nl-NL": "batterijhouder"}]}}
    assert verzenden.box([dev], "nl")[0][1] == ["module", "P1-kabel"]
    assert verzenden.box([dev], "nl", "lrm/usb\np1/bb")[0][1] == ["module", "P1-kabel", "batterijhouder"]  # only its own
    assert verzenden.box([dev], "en", "p1/usb")[0][1] == ["module", "P1 cable", "adapter"]
    with pytest.raises(VaultError, match="taal"):
        verzenden.box([dev], "en", "p1/bb")


def test_room_for_the_real_sets():
    """Two modules with three parts each, help and signature fit above the label, in both languages."""
    parts = ["batterijhouder (BatteryBASE), met 3 AAA-batterijen er al in", "CO₂-sensor (M5Stack CO2L) met kort, gekleurd kabeltje", "module met scherm (M5Stack CoreInk)"]
    devices = [{"type": t, "aantal": 1, "namen": {}, "inhoud": {"nl-NL": parts, "en-US": parts}} for t in ("woonkamermodule", "slimmemetermodule")]
    address = {"naam": "A", "straat": "S", "nummer": "1", "toevoeging": "", "postcode": "1234 AB", "plaats": "X"}
    for taal in ("nl", "en"):
        settings = verzenden.DEFAULTS | {"taal": taal, "organisatie": "Stichting Voorbeeld", "hulp": "Mail naar hulp@example.org\nof bel 000 000 0000", "inhoud": "batterijhouder voor de slimmemetermodule", "opties": "", "afzender": "", "retouradres": ""}
        vellen.make(PdfWriter(), campaign="Proef", url=URL, address=address, ref="ABCD2345", settings=settings, label=None, devices=devices)


def test_other_alphabets_do_not_break_a_sheet():
    assert vellen.printable("Łukasz Şahin één €") == "Lukasz Sahin één €"


def test_printer_check(web):  # noqa: F811
    call(web, "sleutel_maken")
    call(web, "kluis_nieuw")
    call(web, "printer_opslaan", x=1.5, y=-2)
    assert call(web, "verzendinstellingen", campagne_id=0)["printer_x"] == 1.5
    assert base64.b64decode(call(web, "testvel")["bestand"]).startswith(b"%PDF")
