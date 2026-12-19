# AGOS — Installation & Production Deployment Guide

## 1. System Requirements

- **OS:** Windows 10/11, Windows Server 2019+, Ubuntu 22.04+, or macOS 13+
- **Runtime:** Node.js **24.0 or newer** (uses built-in `node:sqlite`)
- **RAM:** 512 MB minimum (2 GB recommended)
- **Disk:** 500 MB free space (plus backup storage)
- **Browser:** Chrome, Edge, Firefox, or Safari (latest 2 versions)

## 2. Standard Installation

```powershell
# 1. Extract or clone the AGOS release folder
cd agos

# 2. Install frontend build dependencies
npm install

# 3. Configure environment
Copy-Item .env.example .env
```

Edit `.env` before going live:

```env
PORT=3001
AGOS_DB_PATH=data/agos.db
AGOS_SENSOR_KEY=replace-with-a-strong-random-key-at-least-32-chars
AGOS_DEMO_MODE=false
NODE_ENV=production
```

> **Security Requirement:** In `NODE_ENV=production`, AGOS refuses to start if `AGOS_SENSOR_KEY` is still set to the default demo key or is shorter than 16 characters.

```powershell
# 4. Build the production frontend
npm run build

# 5. Start the full-stack server
npm start
```

Open `http://localhost:3001` (or your reverse-proxy HTTPS URL).

## 3. Production Hardening Checklist

1. **HTTPS Reverse Proxy:** Place AGOS behind Nginx, Caddy, or Cloudflare Tunnel so session cookies (`Secure; HttpOnly; SameSite=Lax`) are encrypted in transit.
2. **Change Default Admin Password Immediately:** Sign in as `admin@agos.local`, open **System & IoT → Change My Password**, and set a strong unique password. Disable or replace the seeded demo `operator@agos.local` and `crew@agos.local` accounts.
3. **Process Manager:** Run `node server/index.mjs` under `pm2`, `systemd`, or Windows NSSM so it restarts automatically after server reboots.
4. **Automated Backups:** Trigger daily SQLite backups via **System & IoT → Create SQLite Backup** or schedule a copy of `data/backups/`.
