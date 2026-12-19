import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const PASSWORD_ITERATIONS = 120_000;
const PASSWORD_KEYLEN = 32;
const PASSWORD_DIGEST = 'sha256';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto
    .pbkdf2Sync(password, salt, PASSWORD_ITERATIONS, PASSWORD_KEYLEN, PASSWORD_DIGEST)
    .toString('hex');
  return `pbkdf2$${PASSWORD_ITERATIONS}$${salt}$${hash}`;
}

export function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expectedHex = parts[3];
  if (!Number.isFinite(iterations) || !salt || !expectedHex) return false;
  const actual = crypto.pbkdf2Sync(password, salt, iterations, PASSWORD_KEYLEN, PASSWORD_DIGEST);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function makeId(prefix) {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `${prefix}-${ts}-${rand}`;
}

const MIGRATIONS = [
  {
    version: '001_initial_schema',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'operator', 'field_crew')),
          organization TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          is_active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS org_settings (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          organization_name TEXT NOT NULL,
          system_title TEXT NOT NULL,
          system_subtitle TEXT NOT NULL,
          emergency_hotline TEXT NOT NULL,
          contact_email TEXT NOT NULL,
          default_basin_label TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS incidents (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          title TEXT NOT NULL,
          node_id TEXT NOT NULL,
          category TEXT NOT NULL CHECK (category IN ('drain_clog', 'pump_fault', 'road_inundation', 'gate_jam')),
          severity TEXT NOT NULL CHECK (severity IN ('advisory', 'high', 'critical')),
          status TEXT NOT NULL CHECK (status IN ('reported', 'dispatched', 'cleared')),
          clog_impact_pct INTEGER NOT NULL DEFAULT 0,
          assigned_crew TEXT NOT NULL DEFAULT 'Unassigned',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS scenarios (
          id TEXT PRIMARY KEY,
          owner_id TEXT NOT NULL,
          name TEXT NOT NULL,
          rainfall_mm_hr REAL NOT NULL,
          tide_meters REAL NOT NULL,
          siltation_pct REAL NOT NULL,
          active_pump_count INTEGER NOT NULL,
          peak_discharge_cms REAL NOT NULL,
          flooded_node_count INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS shelters (
          id TEXT PRIMARY KEY,
          node_id TEXT NOT NULL,
          name TEXT NOT NULL,
          elevation_m REAL NOT NULL,
          capacity INTEGER NOT NULL,
          occupied_beds INTEGER NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('open', 'full', 'standby')),
          supplies_pct INTEGER NOT NULL DEFAULT 90,
          has_medical_post INTEGER NOT NULL DEFAULT 1,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sensor_telemetry (
          id TEXT PRIMARY KEY,
          device_id TEXT NOT NULL,
          node_id TEXT NOT NULL,
          rainfall_mm_hr REAL NOT NULL,
          water_depth_m REAL NOT NULL,
          tide_meters REAL NOT NULL,
          battery_pct INTEGER NOT NULL,
          signal_rssi INTEGER NOT NULL,
          status TEXT NOT NULL CHECK (status IN ('nominal', 'advisory', 'critical')),
          recorded_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          actor_id TEXT,
          actor_email TEXT NOT NULL,
          actor_role TEXT NOT NULL,
          action TEXT NOT NULL,
          target_type TEXT NOT NULL,
          target_id TEXT,
          details TEXT NOT NULL,
          created_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
        CREATE INDEX IF NOT EXISTS idx_incidents_status ON incidents(status);
        CREATE INDEX IF NOT EXISTS idx_sensor_recorded ON sensor_telemetry(recorded_at DESC);
        CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
      `);
    },
  },
  {
    version: '002_ensure_user_is_active',
    up(db) {
      const cols = db.prepare('PRAGMA table_info(users)').all();
      const hasIsActive = cols.some((c) => c.name === 'is_active');
      if (!hasIsActive) {
        db.exec('ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;');
      }
    },
  },
];

function runMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);
  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  );
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    m.up(db);
    db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(
      m.version,
      new Date().toISOString()
    );
  }
}

export function pruneExpiredSessions(db) {
  const now = new Date().toISOString();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
}

export function pruneRetentionTables(db, maxTelemetry = 5000, maxAudit = 10000) {
  db.prepare(`
    DELETE FROM sensor_telemetry
    WHERE id NOT IN (
      SELECT id FROM sensor_telemetry ORDER BY recorded_at DESC LIMIT ?
    )
  `).run(maxTelemetry);
  db.prepare(`
    DELETE FROM audit_logs
    WHERE id NOT IN (
      SELECT id FROM audit_logs ORDER BY created_at DESC LIMIT ?
    )
  `).run(maxAudit);
}

export function createDatabase(dbPath) {
  const resolved = dbPath === ':memory:' ? ':memory:' : path.resolve(dbPath);
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  runMigrations(db);
  seedInitialData(db);
  pruneExpiredSessions(db);
  return db;
}

function seedInitialData(db) {
  const now = new Date().toISOString();

  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  if (userCount === 0) {
    const insertUser = db.prepare(`
      INSERT INTO users (id, email, display_name, role, organization, password_hash, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
    `);
    insertUser.run(
      'USR-ADMIN',
      'admin@agos.local',
      'DRRMO Chief Admin',
      'admin',
      'Metro Basin DRRMO Command',
      hashPassword('Admin1234!'),
      now
    );
    insertUser.run(
      'USR-OP',
      'operator@agos.local',
      'Engr. Maya Santos',
      'operator',
      'Metro Basin DRRMO Command',
      hashPassword('Operator123!'),
      now
    );
    insertUser.run(
      'USR-CREW',
      'crew@agos.local',
      'Team Alpha Field Lead',
      'field_crew',
      'Drainage Rapid Response Unit',
      hashPassword('Crew1234!'),
      now
    );
  }

  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM org_settings').get().count;
  if (settingsCount === 0) {
    db.prepare(`
      INSERT INTO org_settings (
        id, organization_name, system_title, system_subtitle,
        emergency_hotline, contact_email, default_basin_label, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'Leyte Provincial DRRMO',
      'AGOS',
      'Urban Flood & Drainage Digital Twin',
      '(053) 832-3192 / 911',
      'operations@leyte-agos.local',
      'Leyte — Tacloban–Palo Basin',
      now
    );
  }

  const shelterCount = db.prepare('SELECT COUNT(*) AS count FROM shelters').get().count;
  if (shelterCount === 0) {
    const insertShelter = db.prepare(`
      INSERT INTO shelters (
        id, node_id, name, elevation_m, capacity, occupied_beds,
        status, supplies_pct, has_medical_post, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const shelters = [
      ['SH-01', 'N2', 'Abucay Civic Evacuation Gym', 41.2, 650, 180, 'open', 92, 1],
      ['SH-02', 'N5', 'V&G / Palo Ridge Civic Center', 27.8, 520, 240, 'open', 88, 1],
      ['SH-03', 'N6', 'San Jose Elevated High School', 29.5, 480, 110, 'open', 95, 0],
      ['SH-04', 'N13', 'Leyte Astrodome Command Hall', 14.2, 400, 145, 'open', 84, 1],
    ];
    for (const s of shelters) {
      insertShelter.run(...s, now);
    }
  }

  const incidentCount = db.prepare('SELECT COUNT(*) AS count FROM incidents').get().count;
  if (incidentCount === 0) {
    const insertInc = db.prepare(`
      INSERT INTO incidents (
        id, owner_id, title, node_id, category, severity, status,
        clog_impact_pct, assigned_crew, notes, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertInc.run(
      'INC-SEED-1',
      'USR-OP',
      'Trash rack debris blockage at Real St. Culvert',
      'N9',
      'drain_clog',
      'critical',
      'reported',
      28,
      'Unassigned',
      'Floating solid waste reducing trunk culvert cross-section near Rizal Ave Lowland.',
      '2026-03-15T06:20:00.000Z',
      '2026-03-15T06:20:00.000Z'
    );
    insertInc.run(
      'INC-SEED-2',
      'USR-OP',
      'Silt buildup on Sagkahan intake grating',
      'N7',
      'drain_clog',
      'high',
      'dispatched',
      15,
      'Team Alpha — Declogging Truck 02',
      'Jet-vac unit en route via Real St. North to clear storm grate.',
      '2026-03-15T05:45:00.000Z',
      '2026-03-15T06:05:00.000Z'
    );
  }

  const scenarioCount = db.prepare('SELECT COUNT(*) AS count FROM scenarios').get().count;
  if (scenarioCount === 0) {
    const insertSc = db.prepare(`
      INSERT INTO scenarios (
        id, owner_id, name, rainfall_mm_hr, tide_meters, siltation_pct,
        active_pump_count, peak_discharge_cms, flooded_node_count, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertSc.run(
      'SC-SEED-1',
      'USR-OP',
      'Habagat Baseline — All Pumps Active',
      52,
      1.2,
      18,
      3,
      94.8,
      1,
      '2026-03-14T14:00:00.000Z'
    );
    insertSc.run(
      'SC-SEED-2',
      'USR-OP',
      'Ondoy Peak Stress Test — Pumps Offline',
      95,
      1.8,
      24,
      0,
      214.6,
      7,
      '2026-03-14T15:30:00.000Z'
    );
  }

  const sensorCount = db.prepare('SELECT COUNT(*) AS count FROM sensor_telemetry').get().count;
  if (sensorCount === 0) {
    db.prepare(`
      INSERT INTO sensor_telemetry (
        id, device_id, node_id, rainfall_mm_hr, water_depth_m, tide_meters,
        battery_pct, signal_rssi, status, recorded_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'TEL-SEED-1',
      'ESP32-AGOS-N9',
      'N9',
      52.0,
      0.34,
      1.2,
      94,
      -61,
      'advisory',
      now
    );
  }
}

export function writeAuditLog(db, { actor, action, targetType, targetId = null, details = '' }) {
  const id = makeId('AUD');
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO audit_logs (
      id, actor_id, actor_email, actor_role, action, target_type, target_id, details, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    actor?.id ?? null,
    actor?.email ?? 'system@agos.local',
    actor?.role ?? 'system',
    action,
    targetType,
    targetId,
    String(details).slice(0, 500),
    now
  );
  return id;
}
