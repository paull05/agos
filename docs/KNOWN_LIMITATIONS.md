# AGOS — Known Limitations & Engineering Scope Disclosure

To ensure complete transparency with LGU, institutional, and commercial buyers, the following operational boundaries apply to AGOS v1.1.0:

1. **Decision-Support Model (Not a Certified 2D Hydrodynamic Solver):**
   - AGOS uses steady-state **Rational Method** runoff and **Manning's Equation** conveyance over a 14-node catchment graph.
   - It is designed for rapid planning, tabletop drills, dispatch coordination, and sensor-informed situational awareness — **not** as a legal substitute for 2D finite-element hydrodynamic modeling (e.g., HEC-RAS 2D, EPA SWMM) or official PAGASA / NDRRMC life-safety warnings.

2. **Parametric Reference Topology:**
   - Out of the box, AGOS ships with a calibrated **14-node Marikina–Pasig reference drainage topology** (`src/engine/catchmentData.ts`).
   - Selecting other Philippine urban basins or GPS coordinates re-anchors the map projection and telemetry labels, while retaining the 14-node reference network until calibrated with a client's specific drainage CAD/GIS inventory (offered as an optional onboarding service).

3. **Single-Node SQLite Architecture:**
   - SQLite with WAL mode easily handles typical LGU/campus command centers (tens of concurrent operators and regular IoT sensor polling).
   - High-availability multi-region clustering or thousands of concurrent public viewers would require migrating storage to PostgreSQL behind a load balancer.

4. **IoT Hardware Responsibility:**
   - The included `hardware/esp32_flood_sensor.ino` firmware is a reference implementation. Physical waterproofing, solar/battery safety, lightning surge protection, and field sensor calibration are the responsibility of the hardware installer.
