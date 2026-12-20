# SPDX-License-Identifier: EUPL-1.2
"""The whole route of the tab Versturen in a real browser, with the mock server: new vault, import, invite, address file,
labels, sheets with and without return label, and everything still there after a reload.

    python kluis/tests/browser_versturen.py DIST [MAP FOR SCREENSHOTS]

DIST is the output of kluis/maak.py. Needs playwright and an installed browser (BROWSER=msedge or chrome, the default)."""
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path[:0] = [str(ROOT / 'kluis/src'), str(ROOT / 'kluis/tests')]
from playwright.sync_api import sync_playwright
from pypdf import PdfReader
from test_verzenden import label_pdf

SHOTS = Path(sys.argv[2] if len(sys.argv) > 2 else '.')
SHOTS.mkdir(parents=True, exist_ok=True)
srv = subprocess.Popen([sys.executable, '-I', str(ROOT / 'tools/mock_server.py'), sys.argv[1], '5179'])
t0 = time.time()
log = lambda *a: print(f'{time.time() - t0:5.1f}s', *a, flush=True)
try:
    for _ in range(50):  # until the server answers
        try:
            urllib.request.urlopen('http://127.0.0.1:5179/index.html').close()
            break
        except OSError:
            time.sleep(0.2)
    with sync_playwright() as p:
        b = p.chromium.launch(channel=os.environ.get('BROWSER', 'chrome'), headless=True)
        page = b.new_context(viewport={'width': 1280, 'height': 1500}, accept_downloads=True).new_page()
        page.set_default_timeout(60000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append(m.text))
        reqs = []
        page.on('request', lambda r: ('/api/' in r.url or '/manuals/' in r.url) and reqs.append((r.method, r.url.split('5179')[1], (r.post_data_buffer or b'')[:30])))
        page.goto('http://127.0.0.1:5179/index.html')
        click = lambda name: page.get_by_role('button', name=name, exact=True).click()
        click('Nieuwe kluis maken'); page.locator('#bevestig').wait_for(); log('python gestart')
        body = page.locator('#main').inner_text()
        key = next(w for w in (body + ' ' + ' '.join(page.locator('.key, textarea, pre').all_inner_texts())).split() if w.startswith('AGE-SECRET-KEY-1'))
        page.fill('#bevestig', key[-6:]); page.locator('#main input[type=checkbox]').check(); click('Verder')
        page.fill('#p1', 'vier losse woorden samen'); page.fill('#p2', 'vier losse woorden samen')
        click('Kluis opslaan en openen')
        page.locator('input[type=file]').set_input_files({'name': 'd.csv', 'mimeType': 'text/csv', 'buffer':
            'naam;email;adres;postcode;plaats\nAnna Één;a@example.org;Testlaan 8;1234AB;Testdorp\nBert;b@example.org;Testlaan 8 B;1234 AB;Testdorp\nCor;c@example.org;Plein 1940 12;1234 AC;Testdorp\n'.encode()})
        click('Importeren'); page.get_by_role('cell', name='Cor', exact=True).wait_for(); log('3 deelnemers')
        page.get_by_label('Alles selecteren').check()
        page.get_by_role('tab', name='Uitnodigen').click()
        page.fill('#tok-inline', 'demo'); click('Verbinden')
        page.locator('#camp option', has_text='winter').wait_for(state='attached')
        page.select_option('#camp', '2')
        click('Maak 3 uitnodigingen'); page.locator('#mcamp').wait_for(); log('uitgenodigd')
        page.get_by_role('tab', name='Versturen').click()
        page.get_by_text('niet duidelijk wat het huisnummer is').wait_for()
        assert page.get_by_role('button', name='Maak vellen voor 2 deelnemers').is_disabled()
        click('Standaard voor alle campagnes')
        page.fill('#v-organisatie', 'Stichting Voorbeeldwarmte'); page.fill('#v-hulp', 'Mail naar hulp@example.org'); page.fill('#v-inhoud', 'extra snoer')
        page.fill('#v-retouradres', 'Stichting Voorbeeldwarmte\nAntwoordnummer 0000\n1234 ZZ  DORP')
        click('Opslaan'); page.get_by_text('Extra in de doos: extra snoer').wait_for(); log('standaard opgeslagen')
        with page.expect_download() as d: click('Adressen voor PostNL (2)')
        csv = open(d.value.path(), encoding='utf-8-sig').read(); assert 'Bert;Testlaan;8;B;1234 AB;Testdorp;NL;' in csv and '@' not in csv, csv
        page.get_by_text('2 adressen in het bestand').wait_for()
        page.set_input_files('#vpdf', {'name': 'l.pdf', 'mimeType': 'application/pdf', 'buffer': label_pdf(['PNL-B\nTestlaan 8 B\n1234 AB', 'PNL-A\nonleesbaar'])})
        click('Labels inlezen'); page.get_by_text('niet gevonden: kies zelf').wait_for(); log('labels gelezen (pypdf in de browser)')
        page.screenshot(path=SHOTS / 'labels.png', full_page=True)
        page.get_by_label('Label voor Anna Één').select_option('1')
        page.get_by_text('zelf gekozen').wait_for()
        with page.expect_download() as d: click('Maak vellen voor 2 deelnemers')
        t = [x.extract_text() for x in PdfReader(d.value.path()).pages]
        assert 'Slimmemetermodule' in t[0] and 'korte P1-kabel' in t[0] and 'batterijhouder' in t[0] and 'extra snoer' in t[0], t
        assert len(t) == 2 and 'PNL-A' in t[0] and 'PNL-B' in t[1] and 'Voorbeeld winter 2026' in t[0], t
        log('2 vellen, juiste labels'); page.get_by_text('Print enkelzijdig').wait_for()
        # return label on for this campaign, plain label
        click('Wijzigen voor deze campagne'); page.select_option('#v-retour', 'ja'); page.get_by_label('USB-adapter met USB-C-kabel').check(); page.screenshot(path=SHOTS / 'instellingen.png', full_page=True); click('Opslaan')
        page.get_by_text('Retourlabel: ja').wait_for()
        page.get_by_label('Eigen label').check(); page.get_by_label('Alleen wie nog geen vel heeft').uncheck()
        with page.expect_download() as d: click('Maak vellen voor 2 deelnemers')
        t = [x.extract_text() for x in PdfReader(d.value.path()).pages]
        assert 'USB-adapter' in t[0] and 'USB-adapter' in t[2], t
        assert len(t) == 4 and 'Antwoordnummer 0000' in t[1] and 'Testlaan 8' in t[0], t
        log('4 vellen met retour')
        with page.expect_download() as d: click('Testvel maken')
        page.wait_for_timeout(500)
        page.screenshot(path=SHOTS / 'vellen.png', full_page=True)
        page.reload(); page.fill('#pass', 'vier losse woorden samen'); click('Ontgrendelen')
        page.get_by_role('tab', name='Versturen').click(); page.get_by_text('Retourlabel: ja').wait_for(); page.get_by_text('korte P1-kabel, USB-adapter').wait_for(); log('bewaard na herladen')
        page.set_viewport_size({'width': 420, 'height': 900}); page.wait_for_timeout(200)
        assert page.evaluate('document.documentElement.scrollWidth') <= 420  # no sideways scrolling on a phone
        assert not errors, errors
        # what left the browser: only the number of accounts and the encrypted vault
        sent = {(m, u.split('vaults/')[0], body[:4] if 'vaults/' in u else body) for m, u, body in reqs if body}
        assert sent == {('POST', '/api/admin/campaigns/2/accounts', b'{"count":3}'), ('PUT', '/api/admin/', b'age-')}, sent
        log('klaar: geen fouten, geen persoonsgegevens naar de server')
        b.close()
finally:
    srv.terminate()
