# AGOS — System Administrator Manual

## 1. Staff & Access Control (`System & IoT` Tab)
- **Add Staff Account:** Enter Full Name, Email, Role (`admin`, `operator`, `field_crew`), and initial password (minimum 8 characters).
- **Revoke Access:** Click **Disable** next to any staff member to immediately revoke all active sessions and block future logins.
- **Self-Service Password Change:** Any logged-in user can update their own password under **Change My Password**.

## 2. White-Label Client / LGU Branding
Admins can rebrand the platform without touching source code:
- **Organization / LGU Name** (e.g., `Pasig City DRRMO`)
- **System Brand Title** (e.g., `AGOS Pasig`)
- **System Subtitle**, **Emergency Hotline**, and **Operations Contact Email**

Changes persist to SQLite and immediately update the sidebar, browser title, and printed Situation Reports across all connected tabs.

## 3. Database Backup, Export & Restore

### Creating a Backup
1. Open **System & IoT → Backup & Data Ownership**.
2. Click **Create SQLite Backup** to run an atomic `VACUUM INTO` snapshot stored in `data/backups/agos-backup-<timestamp>.db`.
3. Click **Export Full JSON** to download a complete, human-readable snapshot of settings, users (without password hashes), incidents, scenarios, shelters, sensor telemetry, and audit logs.

### Restoring a Backup
1. Stop the running AGOS server.
2. Run:
   ```powershell
   npm run db:restore -- data/backups/agos-backup-YYYY-MM-DDTHH-MM-SS-MMMZ.db
   ```
   The restore script automatically saves a `pre-restore-safety-*.db` copy before replacing `data/agos.db`.
3. Restart the server with `npm start`.

## 4. IoT Sensor Integration
Configure ESP32 or LoRaWAN gateways to send HTTP `POST /api/sensors/telemetry` with header `X-Sensor-Key: <AGOS_SENSOR_KEY>`. See `hardware/esp32_flood_sensor.ino` and `hardware/sensor-simulator.mjs`.

## 5. Accountability Audit Trail
Every login, password change, user creation/deactivation, branding update, backup, JSON export, incident dispatch/clear, shelter update, and critical sensor alert is logged with timestamp, actor email, and role.
