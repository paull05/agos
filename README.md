# AGOS — Urban Flood & Drainage Digital Twin

**AGOS (Adaptive Geo-Hydrological Operations System)** is a full-stack, self-hosted urban flood digital twin, evacuation routing engine, field operations dispatch platform, and IoT flood-sensor telemetry hub built for **Philippine LGU/DRRMO deployments** and **capstone defenses**.

It runs completely **out-of-the-box with zero cloud lock-in** (no mandatory Firebase or paid Google Maps keys required), powered by a React 19 + TypeScript + Tailwind CSS frontend and a zero-dependency Node.js + SQLite backend.

---

## Key Capabilities

- **2.5D Isometric & Radar Digital Twin**: Real-time interactive catchment relief model across 6 calibrated Philippine urban basins (Marikina Valley, Manila Estero de Paco, Cebu Guadalupe, Davao Matina, Cagayan de Oro, Iloilo Jaro) + GPS anchor support.
- **Physics-Based Hydrology Engine**: Computes sub-basin runoff via the **Rational Method** ($Q = C \cdot i \cdot A$) and culvert conveyance via **Manning's Equation**, factoring in river tailwater/tide, siltation, pump station extraction, floodgate detention, and live field-reported drain clogs.
- **Flood-Aware Dijkstra Evacuation Router**: Dynamically scores road passability (`dry`, `caution`, `blocked`) and computes optimal routes to high-elevation evacuation shelters with live bed-capacity tracking.
- **Role-Based Access Control (RBAC) & SQLite Persistence**: Secure PBKDF2 password hashing, `HttpOnly` session cookies, login rate-limiting, and persistent storage for field incidents, saved hydrological scenarios, shelters, white-label settings, sensor telemetry, and governance audit logs.
- **Live IoT Ultrasonic & Rain-Gauge Telemetry**: Ingests ESP32/LoRaWAN packets via `POST /api/sensors/telemetry` (`X-Sensor-Key`) with real-time Server-Sent Events (`/api/stream`) and a built-in hardware simulator (`npm run sensor:simulate`).
- **White-Label Branding & Printable SitRep**: Admins can customize Organization/LGU Name, System Title, Subtitle, Hotline, and Contact Email directly from the **System & IoT** tab, and print/export formal PDF Situation Reports (`Print SitRep`) or Basin Telemetry CSVs.

---

## Requirements

- **Node.js 24+** (uses built-in `node:sqlite`)
- A modern desktop or mobile browser

---

## Quick Start (Production / Capstone Demo)

```powershell
cd C:\Users\PAUL\Documents\Capstone_2
npm install
npm run build
npm start
```

Open:

```text
http://localhost:3001
```

The SQLite database is automatically created and seeded at `data/agos.db` on first launch.

### Development Mode (Hot Reload)

Run the backend API and Vite dev server in two terminals:

```powershell
# Terminal 1 — SQLite API & SSE Server (port 3001)
npm run server

# Terminal 2 — Vite React Dev Server (port 5173, proxies /api -> 3001)
npm run dev
```

---

## Demo Accounts (Pre-Seeded)

| Role | Email | Password | Permissions |
| --- | --- | --- | --- |
| **DRRMO Admin** | `admin@agos.local` | `Admin1234!` | Full access, White-Label Branding, Audit Trail, IoT Telemetry |
| **Hydrology Operator** | `operator@agos.local` | `Operator123!` | Scenarios, Incidents, Shelters, IoT Telemetry |
| **Field Crew** | `crew@agos.local` | `Crew1234!` | Log/Dispatch/Clear Incidents, Update Shelter Occupancy |

---

## 5-Minute Capstone Defense Flow

1. **Dashboard Overview**: Open `http://localhost:3001`, show live catchment metrics, 6 Philippine basin switcher, and active field alerts.
2. **Digital Twin Stress Test**: Click **Run Crisis Drill** (Typhoon Ondoy 95 mm/hr peak). Toggle pumping stations (`N4`, `N8`, `N12`) and floodgates (`N5`, `N10`) to show real-time flood depth reduction and switch between **2.5D Isometric** and **Radar** views.
3. **Flood-Aware Evacuation Routing**: Open **Evacuation**, pick a flooded origin node (`N9`), and demonstrate Dijkstra rerouting around submerged roads to the nearest open elevated shelter.
4. **Role-Based Operations & Persistence**: Sign in as **Field Crew** (`crew@agos.local`), dispatch and clear a drain-clog incident, and show the culvert capacity immediately recover on the Digital Twin. Refresh the page to prove SQLite persistence.
5. **IoT Telemetry, White-Label & Audit Trail**: Sign in as **DRRMO Admin** (`admin@agos.local`), open **System & IoT**, click **Simulate Typhoon Sensor Surge** (or run `npm run sensor:simulate`), click **Apply to Twin**, customize the **Organization / LGU Name**, and inspect the live **Accountability Audit Trail**.
6. **Executive Output**: Click **Print SitRep (PDF)** or **Export Basin CSV** to demonstrate formal DRRMO reporting.

---

## Commercial / Client Handover Guide

AGOS is designed for fast white-label deployment to LGUs, schools, or private estates:

1. Copy `.env.example` to `.env` and set a strong `AGOS_SENSOR_KEY` and `PORT`.
2. Sign in as `admin@agos.local` and update **System & IoT → White-Label Client / LGU Branding** with the client's name, system title, hotline, and contact email.
3. Deploy behind HTTPS (Nginx / Caddy / Cloudflare Tunnel) with `NODE_ENV=production`.
4. Back up `data/agos.db` on a daily schedule.

---

## IoT Hardware Integration (`hardware/`)

- `hardware/sensor-simulator.mjs` — Streams realistic normal, monsoon advisory, and typhoon critical packets to `POST /api/sensors/telemetry`.
- `hardware/esp32_flood_sensor.ino` — Ready-to-flash ESP32 sketch for a **JSN-SR04T waterproof ultrasonic sensor** + **tipping-bucket rain gauge**.

Run the live simulator while the server is running:

```powershell
npm run sensor:simulate
```

---

## Commercial Documentation Suite (`docs/`)

- [Installation & Production Hardening](docs/INSTALLATION.md)
- [Operator & Field Crew User Manual](docs/USER_MANUAL.md)
- [System Administrator Manual (Users, Backups, White-Label)](docs/ADMIN_MANUAL.md)
- [Known Limitations & Engineering Scope Disclosure](docs/KNOWN_LIMITATIONS.md)
- [Commercial License, Usage Terms & Support Proposal](docs/LICENSE_AND_SUPPORT.md)
- [Client Handover Checklist](docs/CLIENT_HANDOVER_CHECKLIST.md)

Build a clean client deliverable folder (`release/agos-v1.1.0/`) anytime with:

```powershell
npm run package:release
```

## Verification & Automated Tests

```powershell
# TypeScript typecheck
npm run lint

# Full-stack API, RBAC, SQLite, IoT & Audit Trail integration tests
npm test

# Hydrology, Dijkstra Evacuation Router & Geo-Projection unit tests
npm run test:engine

# Production bundle build
npm run build
```
