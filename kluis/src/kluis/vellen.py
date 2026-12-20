# SPDX-License-Identifier: EUPL-1.2
"""The sheets for in the box, as PDF: A4 with one peel-off label of 150 x 100 mm, 10 mm from the left and the bottom.

Sheet 1: the invitation (QR code), what is in the box, and the shipping label. The label goes on the box, the rest in it:
so the invitation and the address always belong together, and any prepared device can go into any box.
Sheet 2, only if the campaign uses a return label: how to send everything back, and that label.

A label from PostNL is placed as it is (vector, not scaled), so its barcode stays sharp.
"""
from __future__ import annotations

import io
import unicodedata

import segno
from pypdf import PageObject, PdfReader, PdfWriter, Transformation
from pypdf.errors import PyPdfError
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject

from .db import VaultError
from .verzenden import box

MM = 72 / 25.4
PAGE_W, PAGE_H = 210.0, 297.0
LABEL = (10.0, 187.0, 150.0, 100.0)  # x, y from the top, width, height
LEFT, WIDTH = 14.0, 182.0
TEXT_END = 176.0  # the next line of text would start here; the line for the sender is at 178

# Widths of Helvetica and Helvetica-Bold (1/1000 em) for the printable ASCII characters; the standard PDF fonts.
_R = [
    278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
    556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278,
    500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469,
    556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
    278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
_B = [
    278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556,
    556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278,
    556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584,
    556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
    333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]
_OTHER = {"ł": "l", "Ł": "L", "đ": "d", "Đ": "D", "ı": "i", "ħ": "h", "‐": "-", "‑": "-"}

TEXTS = {
    "nl": {
        "welkom": "Welkom bij {campagne}",
        "begin": "Fijn dat u meedoet. Begin met de QR-code hiernaast.",
        "stappen": ["Scan de QR-code met de camera van uw telefoon.", "Installeer de app en open daarna de uitnodiging.",
                    "Volg de app om de meetapparaten aan te sluiten."],
        "persoonlijk": "Deze code is persoonlijk. Geef dit vel niet aan anderen. Kreeg u ook een e-mail met een uitnodiging? Dat is dezelfde.",
        "uitnodiging": "Uw uitnodiging", "inhoud": "In deze doos", "hulp": "Hulp nodig?",
        "ook": "Verder", "compleet": "Kruis aan wat u hebt. Mist er iets? Vraag dan om hulp.", "groet": "Met vriendelijke groet,",
        "kenmerk": "Kenmerk", "vel": "vel {n} van {m}",
        "bewaar": "Bewaar dit vel en de doos", "klaar": "Klaar met meten?",
        "terug": ["U krijgt bericht wanneer de metingen stoppen.", "Doe alles terug in deze doos.",
                  "Trek het label hieronder los en plak het over uw eigen adres."],
        "antwoordnummer": "Doe de doos in een brievenbus van PostNL. Een postzegel is niet nodig.",
        "adres": "Plak genoeg postzegels op de doos en verstuur hem met PostNL.",
    },
    "en": {
        "welkom": "Welcome to {campagne}",
        "begin": "Thank you for taking part. Start with the QR code on the right.",
        "stappen": ["Scan the QR code with the camera of your phone.", "Install the app, then open the invitation.",
                    "Follow the app to connect the measurement devices."],
        "persoonlijk": "This code is personal. Do not give this sheet to others. Did you also get an invitation by e-mail? It is the same one.",
        "uitnodiging": "Your invitation", "inhoud": "In this box", "hulp": "Need help?",
        "ook": "Also", "compleet": "Tick what you have. Is anything missing? Then ask for help.", "groet": "Kind regards,",
        "kenmerk": "Reference", "vel": "sheet {n} of {m}",
        "bewaar": "Keep this sheet and the box", "klaar": "Finished measuring?",
        "terug": ["You will hear from us when the measurements stop.", "Put everything back in this box.",
                  "Peel off the label below and stick it over your own address."],
        "antwoordnummer": "Put the box in a PostNL letterbox. You do not need a stamp.",
        "adres": "Put enough stamps on the box and send it with PostNL.",
    },
}
# For the sender and for PostNL, so always in Dutch.
SENDER_LINE = "Voor de verzender: trek dit label los en plak het op de doos."
CORNER = {"antwoordnummer": "Postzegel niet nodig", "adres": "Postzegels"}


def _char(c: str) -> str:
    """The character itself if the standard fonts have it, else without its accent, else '?'."""
    for candidate in (c, _OTHER.get(c, ""), unicodedata.normalize("NFKD", c)[:1]):
        try:
            if candidate and candidate.encode("cp1252"):
                return candidate
        except UnicodeEncodeError:
            continue
    return "?"


def printable(text: str) -> str:
    return "".join(_char(c) for c in unicodedata.normalize("NFC", text) if c >= " ")


def width(text: str, size: float, bold: bool = False) -> float:
    """In mm, for a size in points."""
    table, total = _B if bold else _R, 0
    for c in text:
        base = unicodedata.normalize("NFKD", c)[:1]
        total += table[ord(base) - 32] if " " <= base <= "~" else 600
    return total / 1000 * size / MM


class Sheet:
    """One A4 page; x and y in mm from the top left corner."""

    def __init__(self, shift: tuple[float, float] = (0.0, 0.0)):
        self.shift = shift
        self.ops: list[bytes] = [f"1 0 0 1 {shift[0] * MM:.3f} {-shift[1] * MM:.3f} cm".encode()]

    def text(self, x: float, y: float, text: str, size: float = 11, bold: bool = False) -> float:
        """One line with its top at y; returns the y of the next line."""
        data = printable(text).encode("cp1252").replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")
        base = PAGE_H - y - size * 0.8 / MM
        self.ops.append(f"BT /{'F2' if bold else 'F1'} {size} Tf {x * MM:.3f} {base * MM:.3f} Td (".encode() + data + b") Tj ET")
        return y + size * 1.36 / MM

    def fitting(self, x: float, y: float, w: float, text: str, size: float, bold: bool = False) -> float:
        """One line, smaller if it would not fit."""
        while size > 6 and width(printable(text), size, bold) > w:
            size -= 0.5
        return self.text(x, y, text, size, bold)

    def paragraph(self, x: float, y: float, w: float, text: str, size: float = 11, bold: bool = False) -> float:
        for part in text.splitlines():
            line = ""
            for word in printable(part).split():
                while width(word, size, bold) > w:  # a very long word, such as an address
                    n = next(i for i in range(len(word), 0, -1) if width(word[:i], size, bold) <= w)
                    if line:
                        y, line = self.text(x, y, line, size, bold), ""
                    y, word = self.text(x, y, word[:n], size, bold), word[n:]
                if line and width(f"{line} {word}", size, bold) > w:
                    y, line = self.text(x, y, line, size, bold), word
                else:
                    line = f"{line} {word}".strip()
            y = self.text(x, y, line, size, bold)
        return y

    def steps(self, x: float, y: float, w: float, items: list[str], mark: str = "", size: float = 11) -> float:
        for i, item in enumerate(items, 1):
            self.text(x, y, mark or f"{i}.", size, True)
            y = self.paragraph(x + 7, y, w - 7, item, size) + 1
        return y

    def checklist(self, x: float, y: float, w: float, title: str, items: list[str], size: float = 11) -> float:
        """A heading with a box to tick per item; without items the heading itself gets the box."""
        if not items:
            self.rect(x, y + 0.4, 3, 3, stroke=True)
            return self.paragraph(x + 5, y, w - 5, title, size, True) + 1
        y = self.paragraph(x, y, w, title, size, True) + 0.8
        for item in items:
            self.rect(x, y + 0.4, 3, 3, stroke=True)
            y = self.paragraph(x + 5, y, w - 5, item, size) + 0.8
        return y

    def rect(self, x: float, y: float, w: float, h: float, stroke: bool = False) -> None:
        self.ops.append(f"{x * MM:.3f} {(PAGE_H - y - h) * MM:.3f} {w * MM:.3f} {h * MM:.3f} re {'S' if stroke else 'f'}".encode())

    def qr(self, x: float, y: float, side: float, text: str) -> None:
        rows = [list(r) for r in segno.make(text, error="m", micro=False).matrix]
        unit = side / len(rows)
        for j, row in enumerate(rows):
            start = None
            for i, dark in enumerate([*row, 0]):  # one bar per run of dark modules: no white lines between them
                if dark and start is None:
                    start = i
                elif not dark and start is not None:
                    self.rect(x + start * unit, y + j * unit, (i - start) * unit, unit * 1.01)
                    start = None

    def add_to(self, writer: PdfWriter, label: PageObject | None = None) -> None:
        page = writer.add_blank_page(PAGE_W * MM, PAGE_H * MM)
        fonts = DictionaryObject()
        for key, name in (("/F1", "/Helvetica"), ("/F2", "/Helvetica-Bold")):
            fonts[NameObject(key)] = DictionaryObject({
                NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                NameObject("/BaseFont"): NameObject(name), NameObject("/Encoding"): NameObject("/WinAnsiEncoding")})
        page[NameObject("/Resources")] = DictionaryObject({NameObject("/Font"): fonts})
        stream = DecodedStreamObject()
        stream.set_data(b"q\n" + b"\n".join(self.ops) + b"\nQ")
        page[NameObject("/Contents")] = writer._add_object(stream)
        if label is not None:
            x, y, w, h = LABEL
            lw, lh = float(label.mediabox.width), float(label.mediabox.height)
            tx = (x + w / 2 + self.shift[0]) * MM - lw / 2
            ty = (PAGE_H - y - h / 2 - self.shift[1]) * MM - lh / 2
            page.merge_transformed_page(label, Transformation().translate(tx, ty), over=True, expand=False)


# ---- labels from PostNL ----------------------------------------------------------------------------------------------

def read_labels(data: bytes) -> list[PageObject]:
    """The pages of the PDF, landscape and with their corner at 0,0."""
    out = []
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise VaultError("deze PDF is beveiligd met een wachtwoord")
        for n, source in enumerate(PdfWriter(clone_from=reader).pages, 1):
            source.transfer_rotation_to_content()
            box = source.cropbox
            w, h = float(box.width), float(box.height)
            t = Transformation().translate(-float(box.left), -float(box.bottom))
            if h > w:  # portrait: a quarter turn
                t, w, h = t.rotate(90).translate(h, 0), h, w
            if w > 160 * MM or h > 110 * MM:
                raise VaultError(f"pagina {n} is {w / MM:.0f} x {h / MM:.0f} mm; kies bij PostNL labels op A6, één per pagina")
            page = PageObject.create_blank_page(width=w, height=h)
            page.merge_transformed_page(source, t, expand=False)
            out.append(page)
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError, RecursionError) as e:
        raise VaultError("dit bestand is geen leesbare PDF") from e
    if not out:
        raise VaultError("deze PDF heeft geen pagina's")
    return out


def label_texts(data: bytes) -> list[str]:
    """The text on each page, empty if it has none (a picture) or cannot be read."""
    read_labels(data)  # the checks, with a readable message
    out = []
    for page in PdfReader(io.BytesIO(data)).pages:
        try:
            out.append(page.extract_text() or "")
        except Exception:  # a font pypdf does not know: then the campaign manager assigns the label by hand
            out.append("")
    return out


# ---- the sheets ------------------------------------------------------------------------------------------------------

def _address_label(s: Sheet, top: str, lines: list[str], ref: str = "", corner: str = "") -> None:
    x, y, w, h = LABEL
    s.fitting(x + 7, y + 7, w - 14 - (42 if corner else 0), top, 9)
    if corner:
        s.text(x + w - 7 - width(corner, 9, True), y + 7, corner, 9, True)
    line = y + 36
    for text in lines:
        line = s.fitting(x + 22, line, w - 29, text, 17, True)
    if line > y + h - 12:
        raise VaultError("het adres heeft te veel regels voor het label")
    if ref:
        s.text(x + 7, y + h - 11, ref, 9)


def _mark(s: Sheet, t: dict, ref: str, n: int, m: int) -> None:
    """Next to the label: it stays on the sheet, so the sheets of one participant can be put together."""
    s.text(165, 268, t["kenmerk"], 9)
    s.text(165, 272, ref, 10, True)
    s.text(165, 277, t["vel"].format(n=n, m=m), 9)


def _check_room(y: float) -> None:
    if y > TEXT_END:
        raise VaultError("de tekst past niet boven het label; maak de extra inhoud van de doos of de hulptekst korter")


def make(writer: PdfWriter, *, campaign: str, url: str, address: dict, ref: str, settings: dict,
         label: PageObject | None, devices: list[dict] = (), shift: tuple[float, float] = (0.0, 0.0)) -> int:
    """Adds the sheet (or two) of one participant; returns the number of pages."""
    t = TEXTS[settings["taal"]]
    with_return = settings["retour"] == "ja"
    back = settings["retouradres"].splitlines()
    if with_return and len(back) < 2:
        raise VaultError("het retourlabel staat aan, maar er is geen volledig retouradres ingevuld")
    if with_return and settings["retour_soort"] == "antwoordnummer" and "antwoordnummer" not in settings["retouradres"].lower():
        raise VaultError("bij retour via een antwoordnummer hoort het antwoordnummer in het retouradres")
    total = 2 if with_return else 1

    s = Sheet(shift)
    s.fitting(LEFT, 14, 120, t["welkom"].format(campagne=campaign), 22, True)
    y = s.paragraph(LEFT, 30, 104, t["begin"], 12) + 2
    y = s.steps(LEFT, y, 104, t["stappen"], size=12) + 1
    y = s.paragraph(LEFT, y, 104, t["persoonlijk"], 12)
    s.qr(142, 14, 54, url)
    s.text(169 - width(t["uitnodiging"], 12, True) / 2, 71, t["uitnodiging"], 12, True)
    y = max(y, 77) + 4
    half = (WIDTH - 8) / 2
    contents = box(devices, settings["taal"], settings["opties"])
    extra = [line for line in settings["inhoud"].splitlines() if line]
    if extra:
        contents.append((t["ook"], extra))
    if contents:
        y = s.text(LEFT, y, t["inhoud"], 13, True) + 1
        if settings["hulp"]:
            y = s.text(LEFT, y, t["compleet"], 11) + 1.5
        column = half if len(contents) > 1 else WIDTH
        for i in range(0, len(contents), 2):  # two next to each other
            y = max(s.checklist(LEFT + j * (column + 8), y, column, *c) for j, c in enumerate(contents[i:i + 2])) + 2.5
    top = end = y
    if settings["hulp"]:
        y = s.text(LEFT, y, t["hulp"], 13, True) + 0.5
        end = s.paragraph(LEFT, y, half if settings["organisatie"] else WIDTH, settings["hulp"], 11)
    if settings["organisatie"]:  # next to the help text
        end = max(end, s.paragraph(LEFT + half + 8, top, half, f"{t['groet']}\n{settings['organisatie']}", 11))
    _check_room(end)
    s.text(LEFT, 178, SENDER_LINE, 10)
    if label is None:
        house = " ".join(x for x in (address["nummer"], address["toevoeging"]) if x)
        sender = ", ".join((settings["afzender"] or settings["retouradres"]).splitlines())
        lines = [address["naam"], f"{address['straat']} {house}", f"{address['postcode']}  {address['plaats'].upper()}"]
        _address_label(s, f"Afzender: {sender}" if sender else "", lines, ref)
    _mark(s, t, ref, 1, total)
    s.add_to(writer, label)

    if with_return:
        s = Sheet(shift)
        s.text(LEFT, 14, t["bewaar"], 22, True)
        y = s.text(LEFT, 32, t["klaar"], 13, True) + 1
        y = s.steps(LEFT, y, WIDTH, [*t["terug"], t[settings["retour_soort"]]], size=12) + 2
        if settings["hulp"]:
            y = s.text(LEFT, y, t["hulp"], 13, True) + 1
            y = s.paragraph(LEFT, y, WIDTH, settings["hulp"], 12)
        _check_room(y)
        _address_label(s, "Retour", back, corner=CORNER[settings["retour_soort"]])
        _mark(s, t, ref, 2, total)
        s.add_to(writer)
    return total


def finish(writer: PdfWriter) -> bytes:
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


def test_sheet(shift: tuple[float, float] = (0.0, 0.0)) -> bytes:
    """To check the printer on plain paper first: the outline of the label and a line of exactly 100 mm."""
    s = Sheet(shift)
    s.text(LEFT, 14, "Testvel voor de printer", 22, True)
    y = s.steps(LEFT, 30, WIDTH, [
        "Print dit vel op gewoon papier: enkelzijdig, op 100% (werkelijke grootte, niet passend maken).",
        "Meet de balk hieronder: hij is precies 100 mm lang.",
        "Houd het vel met een leeg stickervel tegen het licht. Het kader valt samen met de rand van het etiket.",
        "Zit het ernaast? Vul de verschuiving in bij Printer en print dit vel opnieuw.",
    ], size=12)
    s.rect(LEFT, y + 6, 100, 1.5)
    s.rect(*LABEL, stroke=True)
    writer = PdfWriter()
    s.add_to(writer)
    return finish(writer)
