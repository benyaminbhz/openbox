<div align="center">
  <img src="build/icon.png" width="96" alt="OpenBox — WinBox-Style OpenWrt Desktop Manager" />
  <h1>OpenBox</h1>
  <p><strong>WinBox-Style Cross-Platform Desktop Manager &amp; LuCI GUI Client for OpenWrt Routers</strong></p>
  <p>
    <img src="https://img.shields.io/badge/version-1.5.0-0ea5e9?style=flat-square" alt="Version 1.5.0" />
    <img src="https://img.shields.io/badge/license-MIT-10b981?style=flat-square" alt="MIT License" />
    <img src="https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-6366f1?style=flat-square" alt="Cross-Platform" />
    <img src="https://img.shields.io/badge/OpenWrt-21.02%20--%2025.12%2B-0284c7?style=flat-square" alt="OpenWrt Compatibility" />
  </p>
</div>

**OpenBox** is a fast, open-source desktop application designed to bring the **MikroTik WinBox** workflow to **OpenWrt**, **ImmortalWrt**, and `ubus`-compatible routers. Built with Electron, React, TypeScript, and Tailwind CSS, OpenBox connects natively over **HTTP/HTTPS `ubus` JSON-RPC** and **SSH** — with **zero router-side agents required**.

---

## Why OpenBox?

| Capability | OpenBox Desktop | Browser LuCI | SSH CLI |
|---|---|---|---|
| Multi-Router Tabbed Workspace | Yes (Side-by-side tabs) | No (1 tab per router) | Separate terminals |
| LAN Neighbor Discovery | Yes (ARP + ubus/SSH probe) | No | Manual scan |
| Dual Transport (Web API `ubus` + SSH) | Yes | Web only | SSH only |
| OS Keyring Secret Encryption | Yes (`safeStorage`) | Browser passwords | Key files |
| Portable Single-File Windows `.exe` | Yes (No installer) | Browser required | Terminal client |
| Agentless on Standard OpenWrt | Yes | Built-in | Built-in |

---

## Complete Feature Set (12 Modules)

1. **WinBox-Style Login, Saved Profiles & LAN Neighbor Discovery**
   - Two WinBox tabs on launch: **Managed** (saved routers with double-click connect, duplicate, and JSON **Import / Export**) and **Neighbors** (automatic multi-subnet LAN discovery via local ARP + concurrent `/ubus` HTTP/HTTPS and Dropbear SSH probing).
   - Separate **`Save`**, **`Test`**, and **`Connect`** actions (plus a `Save to Managed routers when connecting` toggle for ephemeral or saved sessions).
   - Connect via `Connect To` (`192.168.1.1`, `router.example.com:8443`, or `https://...`), `Login`, and `Password`, plus collapsible **Advanced Options** for SSH (`ssh2` key/password), HTTPS/HTTP mode, and self-signed certificate acceptance.
   - OS-level secret encryption via Electron `safeStorage` — passwords and passphrases are never stored in plaintext or exposed to the renderer.
2. **Live Dashboard & Multi-Router Command Palette (`Ctrl+K`)**
   - Grouped, collapsible sidebar with per-tab view memory, middle-click tab close, in-place session reconnect, and a keyboard **Quick Jump Command Palette (`Ctrl+K`)** (`Alt+1..9` shortcuts).
   - Overlap-safe auto-polling (3s, pause/resume) with SVG area sparklines for live Rx/Tx throughput (click any active network device to chart its live traffic!) and LuCI-accurate application memory/load history.
3. **Interfaces, Routes & Local DNS (Full CRUD)**
   - Create, edit, delete, start, stop, and restart logical UCI interfaces (`static`, `dhcp`, `pppoe` with credentials, `unmanaged`) across physical and bridge devices.
   - View live IPv4 routes and add, edit, or delete static UCI routes (`network route`) and custom local DNS domain entries (`dhcp domain`).
4. **Clients, Static DHCP Leases & Wake-on-LAN**
   - Unified active clients view (`All` / `Wireless` / `Wired`) with signal (`dBm`), band, Rx/Tx link rates (`Mbps`), MAC copy, **`Wake` (Wake-on-LAN)** magic packet sender, one-click **`Make Static` / `Edit Static`** DHCP reservation, and Wi-Fi **`Kick`** action.
   - Dedicated **Static Leases** tab with full Add / Edit / Delete CRUD (`dhcp host`) and WoL trigger.
5. **Wireless Management (Full CRUD)**
   - Add new wireless SSIDs (`+ Add SSID`), toggle enable/disable in one click, edit existing networks (SSID, radio, network bridge, WPA2/WPA3 security, passphrase, hidden flag), and delete SSIDs.
   - Configure per-radio settings (`channel`, `htmode`, `country`, `txpower`, `disabled`).
6. **Firewall (Port Forwards, Traffic Rules & Zones)**
   - Full Add / Edit / Toggle / Delete CRUD for **Port Forwards** (`redirect`) and **Traffic Rules** (`rule` with protocol, source/dest zones, CIDRs, and ports), plus **Zone** policy and masquerade controls (`input`, `output`, `forward`, `masq`).
7. **VPN & Tunnels (WireGuard `.conf` Generator + OpenVPN Users & Global Key CRUD)**
   - Manage **OpenVPN Server** accounts (`Add`, `Enable`/`Disable`, `Change Password`, `Delete`), update or rotate the **Global Private Key Password** (invalidating old `.ovpn` files), and download client `.ovpn` profiles directly.
   - Create WireGuard interfaces (`+ Add Tunnel`) with on-router keypair generation, delete tunnels, add/edit/delete peers (including IPv6 endpoints), and generate ready-to-use **WireGuard Client `.conf`** files in one click.
   - Auto-detected OpenVPN and proxy services (`xray`, `sing-box`, `passwall`, `tailscale`, `zerotier`) with start/stop/restart controls.
8. **Policy Routing (`pbr`)**
   - Automatic detection of OpenWrt `pbr`; create, edit, toggle, delete, and reload domain/subnet/port routing policies directly.
9. **System Services**
   - Searchable `/etc/init.d` service manager with live running status, autostart toggles (`enable` / `disable`), and safe `start / stop / restart` controls.
10. **Users & Permissions (RBAC)**
    - WinBox-style multi-user management backed by `/etc/config/rpcd` and custom ACLs (`Full Admin`, `Network & Wi-Fi Operator`, `Read-Only Monitor`), with built-in `root` protection.
11. **Live System Logs & Interactive SSH Terminal (`xterm.js`)**
    - Real-time `logread` streaming (100–1000 lines) with topic filters (`Errors & Warnings`, `Network & VPN`, `DNS & DHCP`), search, auto-scroll, copy, and **`.log` file export**.
    - Lazy-loaded interactive **SSH PTY terminal** powered by `xterm.js` (supports `htop`, `vim`, `tcpdump`, colors, and resize), plus **Command Mode** with history and quick presets over Web API (`ubus`).
12. **Tools, Packages, Cron, Startup (`rc.local`), Backups & UCI Changes**
    - **Diagnostics**: `Ping`, `Traceroute`, and `NSLookup` with optional source interface binding.
    - **Packages**: Auto-detects `apk` (OpenWrt 25.x+) or `opkg`, lists installed packages, runs index updates, and installs or removes packages with safety confirmation.
    - **Cron & Startup**: Live editors for both router `Crontab` (`/etc/crontabs/root`) and boot startup script (`/etc/rc.local`).
    - **System & Backup**: Update hostname & timezone, change `root` password with confirmation match, download **or restore** a `.tar.gz` configuration backup, inspect/revert **pending UCI changes**, or safely reboot.
    - **Update Notifications**: Non-blocking check against GitHub Releases with a dismissible upgrade banner when a newer version is available.

---

## Supported Firmware & Requirements

- **Router Firmware**: OpenWrt 21.02 – 25.12+, ImmortalWrt, and `ubus`/`rpcd`-compatible builds (such as GL.iNet stock OpenWrt firmware) with `/ubus` (`uhttpd-mod-ubus` / LuCI) or SSH (`dropbear` / `openssh-server`).
- **Development Environment**: Node.js 20+ and npm.

---

## Quick Start & Build

```bash
npm install
npm run dev
```

Typecheck, build, and launch locally:

```bash
npm run typecheck
npm test
npm run build
npm start
```

### Portable Windows Executable (`.exe`)

```bash
npm run dist:portable
```

Generates a single standalone portable executable in `release/` (`OpenBox-<version>-portable.exe`) with no installer required.

### macOS and Linux builds

```bash
npm run dist:mac     # run on a Mac: .dmg + .zip for Intel (x64) and Apple Silicon (arm64)
npm run dist:linux   # run on Linux: .AppImage + .deb
```

Each target must be built on its own operating system. The `Build` GitHub Actions workflow does this for all three: run it manually, or push a `v*` tag to attach the Windows, macOS and Linux files to the release.

Notes:
- The macOS build is **not signed or notarized**. On first launch right-click the app and choose **Open** (or allow it under *System Settings → Privacy & Security*).
- Saved router passwords are encrypted with the OS keychain (`safeStorage`). On Linux a keyring such as `gnome-keyring` or KWallet must be installed and unlocked, otherwise OpenBox refuses to store credentials.
- On Ubuntu 24.04 and newer the `AppImage` may need `--no-sandbox` because of the AppArmor user-namespace restriction; the `.deb` package does not.
- Neighbour discovery reads the ARP table (`/proc/net/arp` on Linux, `arp -a` on Windows and macOS).

---

## Frequently Asked Questions (FAQ)

**Is there a WinBox alternative for OpenWrt?**  
Yes. **OpenBox** provides a native WinBox-style desktop GUI for OpenWrt with LAN neighbor discovery, saved router profiles, multi-router tabs, and full network/firewall/VPN configuration.

**Do I need to install an agent or custom package on my OpenWrt router?**  
No. OpenBox communicates directly using OpenWrt's built-in `/ubus` Web API and/or standard SSH (`dropbear`).

**Can OpenBox connect remotely over HTTPS without SSH?**  
Yes. Point `Connect To` to your router's public IP or hostname and HTTPS port (for example `router.example.com:8443`) to manage it over encrypted HTTPS `ubus` JSON-RPC, with optional self-signed certificate acceptance.

**Does OpenBox support both `opkg` and the new `apk` package manager?**  
Yes. OpenBox automatically detects whether your OpenWrt release uses `apk` (OpenWrt 25.12+) or `opkg` and adapts package listing, updates, installs, and removals seamlessly.

---

## License

MIT — see [LICENSE](LICENSE).
