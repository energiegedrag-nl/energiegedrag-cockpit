# SPDX-License-Identifier: EUPL-1.2
"""The QR code of an invitation can be read from the screen: opens the built Cockpit with the mock server, asks for a new
link and decodes a screenshot of the code, on a wide and on a narrow screen.

    python tools/browser_qr.py dist [FOLDER FOR SCREENSHOTS]

Needs playwright, opencv-python-headless and an installed browser (BROWSER=msedge or chrome, the default)."""
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

import cv2
from playwright.sync_api import sync_playwright

SHOTS = Path(sys.argv[2] if len(sys.argv) > 2 else ".")
SHOTS.mkdir(parents=True, exist_ok=True)
URL = "http://127.0.0.1:5181/"
# As long as a real link: a signed token of about 285 characters.
LINK = "https://energiegedrag.nl/nfh/activate?prod_token=" + "".join("eyJhbGciOiJFUzI1NiIsInR5cCI6IkpXVCJ9"[i * 7 % 36] + str(i % 10) for i in range(142))

server = subprocess.Popen([sys.executable, str(Path(__file__).with_name("mock_server.py")), sys.argv[1], "5181"])
try:
    for _ in range(50):
        try:
            urllib.request.urlopen(URL).close()
            break
        except OSError:
            time.sleep(0.2)
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=os.environ.get("BROWSER", "chrome"), headless=True)
        for width in (1280, 400):
            page = browser.new_context(viewport={"width": width, "height": 900}, locale="nl-NL").new_page()
            page.set_default_timeout(15000)
            page.add_init_script("sessionStorage.setItem('cockpit.adminToken', 'demo')")
            page.route("**/api/admin/accounts/*/invitation", lambda r: r.fulfill(
                content_type="application/json", body=json.dumps({"account_id": 3, "invitation_url": LINK})))
            page.goto(URL + "#/campagne/2")
            page.get_by_role("button", name="Nieuwe link", exact=True).first.click()
            code = page.locator("svg.qr")
            code.wait_for()
            page.screenshot(path=SHOTS / f"cockpit-{width}.png", full_page=True)
            file = SHOTS / f"qr-{width}.png"
            code.screenshot(path=file)
            text, _, _ = cv2.QRCodeDetector().detectAndDecode(cv2.imread(str(file)))
            size = code.bounding_box()["width"]
            print(f"screen {width}: code of {size:.0f} pixels, read: {text == LINK}", flush=True)
            assert text == LINK
        browser.close()
finally:
    server.terminate()
