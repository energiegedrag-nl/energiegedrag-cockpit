# Energiegedrag Cockpit

Web portal in which researchers set up [NeedForHeat](https://github.com/energiegedrag-nl/needforheat-server-api) campaigns, invite participants and see per participant and per data source whether measurements keep coming in.

## Table of contents
* [General info](#general-info)
* [Deploying](#deploying)
* [Developing](#developing)
* [Features](#features)
* [Contributing](#contributing)
* [Status](#status)
* [License](#license)
* [Credits](#credits)

## General info
A NeedForHeat campaign used to be set up and followed with `curl` calls and database queries. The Cockpit puts that in a browser:

- **Campaigns**: overview with state (planned, running, ended), number of participants and how many activated the app; create a campaign from an existing app and data source list; change info page, start and end date.
- **Invitations**: create any number of pseudonymous participant accounts at once, each with a personal activation link and QR code to print or send. Links are shown once; a participant who lost one gets a new link.
- **Flash station**: connect a device over USB (Chrome or Edge, Web Serial), write a mirrored firmware release after checking its SHA-256, read the provisioning QR code from the console, register the device in the inventory and print a label. Only flash is written, never eFuses.
- **Inventory**: every flashed device by MAC address with its life cycle (flashed, assigned, shipped, returned, erased), history, and whether the app activated it.
- **Monitoring**: a table of participants × data sources with the latest upload and a state (on time, waiting for first data, late, not connected). *Late* uses each data source's `notification_threshold`, the same rule the app uses to warn participants. Filters for *attention needed*, *incomplete* and *invited*.

The Cockpit stores no names or e-mail addresses: participants are account numbers. Keep the link between a person and a number in your own administration.

How to flash, label and track devices for a campaign: [docs/deploying-devices.md](docs/deploying-devices.md). The design is described in [docs/ontwerp.md](docs/ontwerp.md) and [docs/kluis.md](docs/kluis.md) (Dutch). The interface is in Dutch and English, and light or dark: both follow the computer unless chosen otherwise in the top bar (kept in the browser), as in the app. Later phases (OIDC login, server-side mail) are listed in the [`cockpit` TODO](https://github.com/energiegedrag-nl/needforheat-server-api/blob/main/TODO.md#cockpit).

## Deploying

### Prerequisites
- `needforheat-server-api` with the `/admin` routes ([PR #22](https://github.com/energiegedrag-nl/needforheat-server-api/pull/22)) and the inventory ([PR #23](https://github.com/energiegedrag-nl/needforheat-server-api/pull/23));
- an admin token: `docker compose exec api needforheat-server-api admin create -n <name> -e <yyyy-mm-dd>`;
- Docker, on the same Docker network as the API.

### Steps
On a NeedForHeat server, deploy the stack `cockpit/<env>` from [needforheat-server-configuration](https://github.com/energiegedrag-nl/needforheat-server-configuration/tree/main/cockpit): it runs the images that this repository publishes on GHCR (`ghcr.io/energiegedrag-nl/energiegedrag-cockpit` and `ghcr.io/energiegedrag-nl/energiegedrag-cockpit-mirror`, tag `main` or a version). The steps below do the same by hand.

1. Build the image: `docker build -t energiegedrag-cockpit .`
2. Run it next to the API; `API_UPSTREAM` is where nginx finds the API (default `http://api:8080`):
   ```shell
   docker run -d --name cockpit --network <api-network> -e API_UPSTREAM=http://api:8080 energiegedrag-cockpit
   ```
3. For the flash station, run the firmware mirror and share its volume with the Cockpit at `/usr/share/nginx/html/firmware` (read-only):
   ```shell
   docker build -t energiegedrag-firmware-mirror mirror
   docker run -d --name firmware-mirror -v firmware:/firmware energiegedrag-firmware-mirror
   ```
   It mirrors the releases of the NeedForHeat firmware repositories every 6 hours (`FIRMWARE_REPOS`, `MIRROR_INTERVAL`), checks each zip against the SHA-256 GitHub reports, derives the flash offsets from the bootloader header, the `sdkconfig` at the release tag and the partition table, and refuses builds with secure boot or flash encryption.
   For "Handleidingen › Nu bijwerken" on the overview, start [needforheat-manual-server](https://github.com/energiegedrag-nl/needforheat-manual-server) with `NFH_ADMIN_ADDR=:8081` and `NFH_ADMIN_TOKEN`, and give the Cockpit `MANUALS_UPSTREAM` (default `http://needforheat-manual-server:8081`) and the same `MANUALS_ADMIN_TOKEN`. nginx only passes the request on after the API accepted the admin token.
4. Publish it **only on the LAN or via a VPN** (a reverse-proxy rule that admits local addresses only), for example as `cockpit.energiegedrag.nl`. The public API route must not pass `/admin`.
5. Open the Cockpit and paste the admin token. It is kept in `sessionStorage` and is gone when the tab closes.

nginx serves the Cockpit and proxies `/api/` to the API, so browser and API share one origin (no CORS) and the token is only sent to that host.

### Your own brand
The Cockpit takes its name and colours from [`brand.json`](brand.json): the same file as `apps/expo/brand.json` in [needforheat-gearup-app](https://github.com/energiegedrag-nl/needforheat-gearup-app) (see its `BRANDING.md`) and `brand.json` in [needforheat-manuals](https://github.com/energiegedrag-nl/needforheat-manuals). Copy that file here and rebuild; app, manual pages and Cockpit then look alike, in light and dark mode. The header reads "`<name>` Cockpit". [`src/brand.ts`](src/brand.ts) turns the palettes into the CSS variables of [`src/styles.css`](src/styles.css); state colours (on time, waiting, late) are derived from `success`, `warning` and `error`. `npm test` fails when a brand gives text too little contrast.

## Developing

### Prerequisites
Node.js 22 and a running `needforheat-server-api` (local or through an SSH tunnel).

```shell
npm install
NFH_API=http://localhost:8080 npm run dev   # Vite proxies /api to NFH_API
npm test                                   # unit tests (Vitest)
npm run build                              # typecheck and production build in dist/
python -m unittest discover -s mirror      # firmware mirror tests
python -m pytest kluis/tests               # local vault tests (age, database, mail)
python kluis/maak.py --uit kluis/dist      # build the local vault (downloads and checks Pyodide)
```

Without a server: `tools/mock_server.py` serves a build with a fake `/api` (sample campaigns, inventory, vault storage; token `demo`), e.g. the Cockpit on 5178 and the vault on 5179:

```shell
python -I tools/mock_server.py dist 5178 <firmware-mirror-dir>
MOCK_LOG=1 python -I tools/mock_server.py kluis/dist 5179
```

Stack: TypeScript, React 18, Vite, TanStack Query. API types: [`src/types.ts`](src/types.ts), matching package `needforheat/cockpit` of the server.

## Features
Ready:
* campaign overview, creation and settings;
* invitations with link and QR code, new link for a lost invitation;
* monitoring per participant and data source, refreshed every minute;
* flash station (Web Serial, esptool-js) with firmware mirror, labels and device inventory.

To-do:
* set up apps, device types and data source lists in the Cockpit (now: runbook);
* per-device NVS image (server host name, Bluetooth addresses) and Bluetooth provisioning from the browser;
* test the flash station on hardware;
* OIDC login with roles and an audit log;
* invitations and reminders by mail from the server;
* print an insert sheet per participant for the letterbox parcel: the existing welcome sheet (contents of the box, return instructions) with the QR code of the personal invitation, a peel-off address label and a peel-off return label. Any prepared device can go into any box, because only the sheet is personal;
* integration with PostNL (not urgent): make shipping and return labels for letterbox parcels from the Cockpit and show the track & trace status per participant. To decide first: which PostNL service and contract, what a return costs compared with a reply number (*antwoordnummer*), and how to keep addresses off our server (they are in the local vault; PostNL does need them);
* export per campaign for analysis.

## Contributing
See [CONTRIBUTING.md](CONTRIBUTING.md).

## Status
Project is: _in progress_. First version, not yet deployed.

## License
This software is available under the [European Union Public Licence v1.2 (EUPL-1.2)](LICENSE), © 2026 Henri ter Hofte. Source files carry an `SPDX-License-Identifier: EUPL-1.2` header.

## Credits
Author:
* Henri ter Hofte · [@henriterhofte](https://github.com/henriterhofte)

The Cockpit builds on ideas developed while working on [NeedForHeat](https://github.com/energietransitie) at Windesheim University of Applied Sciences.

Built on [React](https://react.dev), [Vite](https://vitejs.dev), [TanStack Query](https://tanstack.com/query), [node-qrcode](https://github.com/soldair/node-qrcode) and [esptool-js](https://github.com/espressif/esptool-js); the firmware manifest follows [ESP Web Tools](https://github.com/esphome/esp-web-tools).
