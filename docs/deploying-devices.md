# Deploying devices

How a campaign team gets NeedForHeat measurement devices from a firmware release to a participant's home, with the Cockpit. The Cockpit's interface is in Dutch or English (top bar); this guide gives the English labels.

What happens on the device after that (provisioning with the app, measuring, uploading) is described in the [generic firmware documentation](https://energiegedrag-nl.github.io/needforheat-generic-firmware/); writing and releasing firmware is in its [Releasing](https://energiegedrag-nl.github.io/needforheat-generic-firmware/releasing/releasing/) page.

## What you need

* the Cockpit, reachable on the LAN or over a VPN, and an admin token (see the [README](../README.md#deploying));
* Chrome or Edge on a computer with a USB port: the flash station uses Web Serial, which other browsers lack;
* a USB **data** cable (charge-only cables do not show a serial port). The M5Stack CoreInk uses a CH9102 USB-to-serial chip; if no port appears, install the [WCH driver](https://www.wch-ic.com/downloads/CH9102_PDF.html);
* a label printer or plain printer for the QR code labels.

The firmware itself comes from the **firmware mirror**: every 6 hours it fetches the published releases of the firmware repositories in `FIRMWARE_REPOS`, checks each zip against the SHA-256 that GitHub reports, and derives the flash offsets from the bootloader, the `sdkconfig` at the release tag and the partition table. It refuses builds with secure boot or flash encryption. *Fetch now* on the flash station fetches at once, for a release that was just published.

## Flashing a new device

1. Open **Flash station**, and **Choose firmware…**: the device firmware and version. Tick *Show pre-releases* to see release candidates (for tests, not for participants).
2. Leave **Erase fully first** on for a new or unknown device: it removes old firmware, Wi-Fi credentials and tokens, and the device makes a new activation secret.
3. **Connect device** and pick its serial port in the browser's dialog. The station connects to the bootloader, reads the chip and the MAC address, and looks the device up in the inventory.
4. **Flash**. The station writes every part and checks it (MD5), restarts the device and reads its console until the device prints its provisioning QR code (`QR Code Payload: …`). On the CoreInk the same QR code appears on the screen.
5. The device is registered in the **Inventory** as *flashed*, with its name, type, firmware version and MAC address. **Print label**: the label has the QR code with "Scan with the NeedForHeat app"; stick it on the back of the device.
6. **Next device**.

If writing fails, tick *Flash slowly (115200 baud, on write errors)* and try again; a different cable or USB port often helps too.

## Inventory

The **Inventory** lists every flashed device by MAC address with its state and history:

| State | Meaning |
|---|---|
| flashed | flashed and labelled, in stock |
| assigned | assigned to a participant |
| shipped | sent to the participant |
| returned | back in the lab |
| erased | erased, without firmware |

It also shows whether the app has activated the device (*Activated by the app*) and for which participant. Actions per device: **Send back**, **Take back** (back in the lab, still the participant's, for example for a repair), and **Release** (the device leaves the participant: their measurements stay with them, the old link no longer works). **Release a device by name** does the same for a device that is not at hand.

## A device comes back

Connect it in the flash station. When the device still belongs to a participant, the station asks **What happens to that link?**:

* **Connect again as a new device**, for the same or another participant: release. The old link stops and the old measurements stay with the old participant; the device gets a new activation secret and label.
* **Keep the same device after repair**, for the same participant: the inventory shows it as returned, ready to send back. The new activation secret is passed to the server; the participant connects the device again with the app. Not available when the chosen firmware makes it another kind of device (for example a living room module that becomes a P1 reader): it then gets another name.

**Erase only (return)** erases the device without flashing, for devices that leave the stock.

## Presence detection

Devices with presence detection count the participants' smartphones. Participants register their phones themselves in the device menu (*Smartphones*), as described in the device's manual. To register phones before shipping a device, see [Presence detection](https://energiegedrag-nl.github.io/needforheat-generic-firmware/deploying/presence-detection/) in the firmware documentation; the flash station cannot write that list yet.

## Following the devices

**Monitoring** shows per participant and data source the latest upload and a state: on time, waiting for first data, late, or not connected. *Late* uses each data source type's `notification_threshold`, the same rule as the app. A device on battery uploads only every few hours (its upload interval), so a gap of up to one upload interval is normal.
