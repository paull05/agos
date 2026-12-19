# AGOS — Operator & Field Crew User Manual

## 1. Signing In

Click the operator card at the bottom-left of the sidebar to open **Command Center Sign In**.

| Role | Primary Responsibilities |
| --- | --- |
| **DRRMO Admin** | Full system control, staff accounts, white-label branding, database backups/exports, audit logs |
| **Hydrology Operator** | Flood simulations, saved scenarios, incident management, shelter tracking, IoT sensor sync |
| **Field Crew** | Logging field drain clogs/faults, dispatching & clearing incidents, updating shelter occupancy |

## 2. Core Workflows

### A. Dashboard Hub
- View real-time basin discharge, peak inundation depth, flooded station count, shelter bed availability, and active field clogs.
- Switch storm presets (`Dry Baseline`, `Habagat Monsoon`, `Typhoon Ondoy`, `Signal #3 Extreme`) from the top-left scenario switcher.

### B. Digital Twin (2.5D Isometric & Radar)
- Adjust **Rainfall (mm/hr)**, **River Tide / Tailwater (m)**, and **Drainage Siltation (%)** sliders.
- Toggle pumping stations (`N4`, `N8`, `N12`) and floodgates (`N5`, `N10`) to evaluate peak discharge shaving.
- Click any node on the canvas to inspect Manning conveyance capacity, water depth, and jump directly to **Evacuation Routing** or **Log Field Incident**.
- Save benchmark runs via **Save Scenario** (Admin/Operator).

### C. Flood-Aware Evacuation Router
- Select an origin barangay/station and choose **Auto (Safest Open Shelter)** or a specific shelter.
- The Dijkstra router automatically avoids submerged corridors (`blocked`) and prioritizes dry/caution routes with available shelter beds.
- Update live shelter occupancy and status (`open`, `full`, `standby`) directly from the shelter cards.

### D. Field Operations Dispatch
- Log new incidents (culvert clog, pump fault, road inundation, gate jam) with estimated clog impact `%`.
- Active drain clogs dynamically reduce the target node's Manning conveyance capacity on the Digital Twin until a crew marks the incident **Cleared**.

### E. Analytics & Executive Situation Reports
- Inspect the 24-hour mitigated vs. unmitigated hydrograph and station vulnerability table.
- Click **Export Basin CSV** for spreadsheet analysis or **Print SitRep (PDF)** for formal DRRMO briefings.
