import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createDatabase,
  hashPassword,
  makeId,
  pruneExpiredSessions,
  pruneRetentionTables,
  verifyPassword,
  writeAuditLog,
} from './db.mjs';
import { loadEnvFile } from './env.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');
const DEFAULT_DEMO_SENSOR_KEY = 'agos-demo-sensor-key-2026';

loadEnvFile(path.join(ROOT_DIR, '.env'));

const VALID_ROLES = new Set(['admin', 'operator', 'field_crew']);
const VALID_CATEGORIES = new Set(['drain_clog', 'pump_fault', 'road_inundation', 'gate_jam']);
const VALID_SEVERITIES = new Set(['advisory', 'high', 'critical']);
const VALID_SHELTER_STATUS = new Set(['open', 'full', 'standby']);
const VALID_NODE_IDS = new Set([
  'N1', 'N2', 'N3', 'N4', 'N5', 'N6', 'N7',
  'N8', 'N9', 'N10', 'N11', 'N12', 'N13', 'N14',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) result[key] = decodeURIComponent(val);
  }
  return result;
}

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self' https://accounts.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://*.googleusercontent.com; connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com; frame-src https://accounts.google.com; frame-ancestors 'none';"
  );
}

function sendJson(res, status, payload, extraHeaders = {}) {
  setSecurityHeaders(res);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function readJsonBody(req, maxBytes = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('INVALID_JSON'));
      }
    });
    req.on('error', reject);
  });
}

function isSameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser clients (curl, ESP32, node:test) do not send Origin
  const host = req.headers.host;
  if (!host) return false;
  try {
    const parsed = new URL(origin);
    if (parsed.host === host) return true;
    // Allow local Vite dev proxy (localhost:5173 -> localhost:3001)
    const isLocalOrigin = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    const isLocalHost = host.startsWith('localhost:') || host.startsWith('127.0.0.1:');
    return isLocalOrigin && isLocalHost;
  } catch {
    return false;
  }
}

function mapUser(row) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    organization: row.organization,
    isActive: Boolean(row.is_active),
    createdAtIso: row.created_at,
  };
}

function mapIncident(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    nodeId: row.node_id,
    category: row.category,
    severity: row.severity,
    status: row.status,
    clogImpactPct: Number(row.clog_impact_pct),
    assignedCrew: row.assigned_crew,
    notes: row.notes,
    createdAtIso: row.created_at,
    updatedAtIso: row.updated_at,
  };
}

function mapScenario(row) {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    rainfallMmHr: Number(row.rainfall_mm_hr),
    tideMeters: Number(row.tide_meters),
    siltationPct: Number(row.siltation_pct),
    activePumpCount: Number(row.active_pump_count),
    peakDischargeCms: Number(row.peak_discharge_cms),
    floodedNodeCount: Number(row.flooded_node_count),
    createdAtIso: row.created_at,
  };
}

function mapShelter(row) {
  return {
    id: row.id,
    nodeId: row.node_id,
    name: row.name,
    elevationM: Number(row.elevation_m),
    capacity: Number(row.capacity),
    occupiedBeds: Number(row.occupied_beds),
    status: row.status,
    suppliesPct: Number(row.supplies_pct),
    hasMedicalPost: Boolean(row.has_medical_post),
  };
}

function mapSettings(row) {
  return {
    organizationName: row.organization_name,
    systemTitle: row.system_title,
    systemSubtitle: row.system_subtitle,
    emergencyHotline: row.emergency_hotline,
    contactEmail: row.contact_email,
    defaultBasinLabel: row.default_basin_label,
    updatedAtIso: row.updated_at,
  };
}

function mapSensor(row) {
  return {
    id: row.id,
    deviceId: row.device_id,
    nodeId: row.node_id,
    rainfallMmHr: Number(row.rainfall_mm_hr),
    waterDepthM: Number(row.water_depth_m),
    tideMeters: Number(row.tide_meters),
    batteryPct: Number(row.battery_pct),
    signalRssi: Number(row.signal_rssi),
    status: row.status,
    recordedAtIso: row.recorded_at,
  };
}

function mapAudit(row) {
  return {
    id: row.id,
    actorId: row.actor_id,
    actorEmail: row.actor_email,
    actorRole: row.actor_role,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    details: row.details,
    createdAtIso: row.created_at,
  };
}

export function createAgosServer(options = {}) {
  const nodeEnv = options.nodeEnv ?? process.env.NODE_ENV ?? 'development';
  const isProd = nodeEnv === 'production';
  const sensorKey = options.sensorKey ?? process.env.AGOS_SENSOR_KEY ?? DEFAULT_DEMO_SENSOR_KEY;

  if (isProd && (!sensorKey || sensorKey === DEFAULT_DEMO_SENSOR_KEY || sensorKey.length < 16)) {
    throw new Error(
      'SECURITY_CONFIG_ERROR: In production (NODE_ENV=production), AGOS_SENSOR_KEY must be set to a unique secret of at least 16 characters (cannot use the default demo key).'
    );
  }

  const demoMode =
    options.demoMode ??
    (process.env.AGOS_DEMO_MODE !== undefined
      ? process.env.AGOS_DEMO_MODE === 'true'
      : !isProd);
  const googleClientId =
    options.googleClientId ??
    process.env.VITE_GOOGLE_CLIENT_ID ??
    process.env.GOOGLE_CLIENT_ID ??
    '';

  const dbPath = options.dbPath ?? process.env.AGOS_DB_PATH ?? path.join(ROOT_DIR, 'data', 'agos.db');
  const backupDir =
    options.backupDir ??
    (dbPath === ':memory:'
      ? path.join(ROOT_DIR, 'data', 'backups')
      : path.join(path.dirname(path.resolve(dbPath)), 'backups'));
  const distDir = options.distDir ?? DIST_DIR;

  const db = createDatabase(dbPath);
  const sseClients = new Set();
  const loginAttempts = new Map();

  // Periodic maintenance: prune expired sessions & cap high-volume tables
  const maintenanceTimer = setInterval(() => {
    try {
      pruneExpiredSessions(db);
      pruneRetentionTables(db);
    } catch {
      // ignore if closing
    }
  }, 15 * 60 * 1000);
  maintenanceTimer.unref?.();

  function broadcast(eventName, payload) {
    const msg = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(msg);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function getSessionUser(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.agos_session;
    if (!token) return null;
    const row = db
      .prepare(`
        SELECT u.id, u.email, u.display_name, u.role, u.organization, u.is_active, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
      `)
      .get(token);
    if (!row) return null;
    if (!row.is_active || Date.parse(row.expires_at) < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return null;
    }
    return {
      id: row.id,
      email: row.email,
      displayName: row.display_name,
      role: row.role,
      organization: row.organization,
    };
  }

  function getWorkspacePayload(user) {
    const incidents = db
      .prepare('SELECT * FROM incidents ORDER BY created_at DESC LIMIT 100')
      .all()
      .map(mapIncident);
    const scenarios = db
      .prepare('SELECT * FROM scenarios ORDER BY created_at DESC LIMIT 50')
      .all()
      .map(mapScenario);
    const shelters = db
      .prepare('SELECT * FROM shelters ORDER BY id ASC')
      .all()
      .map(mapShelter);
    const settingsRow = db.prepare('SELECT * FROM org_settings WHERE id = 1').get();
    const latestSensors = db
      .prepare('SELECT * FROM sensor_telemetry ORDER BY recorded_at DESC LIMIT 12')
      .all()
      .map(mapSensor);
    return {
      user,
      demoMode,
      googleClientId,
      settings: mapSettings(settingsRow),
      incidents,
      scenarios,
      shelters,
      sensors: latestSensors,
    };
  }

  function listBackups() {
    if (!fs.existsSync(backupDir)) return [];
    return fs
      .readdirSync(backupDir)
      .filter((f) => f.endsWith('.db'))
      .map((name) => {
        const stat = fs.statSync(path.join(backupDir, name));
        return {
          filename: name,
          sizeBytes: stat.size,
          createdAtIso: stat.mtime.toISOString(),
        };
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  }

  function checkRateLimit(ip) {
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    const entry = loginAttempts.get(ip) ?? [];
    const recent = entry.filter((t) => now - t < windowMs);
    if (recent.length >= 15) {
      loginAttempts.set(ip, recent);
      return false;
    }
    recent.push(now);
    loginAttempts.set(ip, recent);
    return true;
  }

  function serveStatic(req, res, pathname) {
    if (!fs.existsSync(distDir)) {
      sendJson(res, 404, { error: 'Frontend build not found. Run `npm run build` first.' });
      return;
    }
    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    let filePath = path.join(distDir, safePath === '/' ? 'index.html' : safePath);
    if (!filePath.startsWith(distDir)) {
      sendJson(res, 403, { error: 'Forbidden' });
      return;
    }
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(distDir, 'index.html');
    }
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    setSecurityHeaders(res);
    res.writeHead(200, { 'Content-Type': mime });
    fs.createReadStream(filePath).pipe(res);
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const method = req.method || 'GET';

    try {
      // CSRF Origin guard for state-changing API requests (exempt IoT sensor key endpoint)
      const isMutating = method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE';
      const isSensorKeyRequest = pathname === '/api/sensors/telemetry' && Boolean(req.headers['x-sensor-key']);
      if (isMutating && pathname.startsWith('/api/') && !isSensorKeyRequest && !isSameOrigin(req)) {
        return sendJson(res, 403, { error: 'Cross-origin request rejected by CSRF guard.' });
      }

      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          status: 'ok',
          service: 'agos-digital-twin',
          version: '1.2.0',
          mode: isProd ? 'production' : 'development',
          timestamp: new Date().toISOString(),
        });
      }

      if (method === 'GET' && pathname === '/api/bootstrap') {
        const user = getSessionUser(req);
        return sendJson(res, 200, getWorkspacePayload(user));
      }

      if (method === 'GET' && pathname === '/api/stream') {
        setSecurityHeaders(res);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
        sseClients.add(res);
        const keepAlive = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(keepAlive);
            sseClients.delete(res);
          }
        }, 25000);
        req.on('close', () => {
          clearInterval(keepAlive);
          sseClients.delete(res);
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = getSessionUser(req);
        return sendJson(res, 200, { user });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const ip = req.socket.remoteAddress || 'local';
        if (!checkRateLimit(ip)) {
          return sendJson(res, 429, { error: 'Too many login attempts. Please wait a few minutes.' });
        }
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase();
        const password = String(body.password || '');
        if (!email || !password) {
          return sendJson(res, 400, { error: 'Email and password are required.' });
        }
        const userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (!userRow || !verifyPassword(password, userRow.password_hash)) {
          return sendJson(res, 401, { error: 'Invalid email or password.' });
        }
        if (!userRow.is_active) {
          return sendJson(res, 403, { error: 'This operator account has been deactivated by an administrator.' });
        }
        const token = crypto.randomBytes(32).toString('hex');
        const now = new Date();
        const expires = new Date(now.getTime() + 12 * 60 * 60 * 1000);
        db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
          .run(token, userRow.id, now.toISOString(), expires.toISOString());

        const user = {
          id: userRow.id,
          email: userRow.email,
          displayName: userRow.display_name,
          role: userRow.role,
          organization: userRow.organization,
        };
        writeAuditLog(db, {
          actor: user,
          action: 'auth.login',
          targetType: 'session',
          targetId: user.id,
          details: `Signed in as ${user.role}`,
        });

        const cookieParts = [
          `agos_session=${token}`,
          'HttpOnly',
          'SameSite=Lax',
          'Path=/',
          `Max-Age=${12 * 60 * 60}`,
        ];
        if (isProd) cookieParts.push('Secure');

        return sendJson(res, 200, { user }, { 'Set-Cookie': cookieParts.join('; ') });
      }

      if (method === 'POST' && pathname === '/api/auth/register') {
        const ip = req.socket.remoteAddress || 'local';
        if (!checkRateLimit(ip)) {
          return sendJson(res, 429, { error: 'Too many attempts. Please wait a few minutes.' });
        }
        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
        const displayName = String(body.displayName || '').trim().slice(0, 100);
        const password = String(body.password || '');
        if (!email || !email.includes('@')) {
          return sendJson(res, 400, { error: 'Please enter a valid email address.' });
        }
        if (!displayName) {
          return sendJson(res, 400, { error: 'Please enter your full name.' });
        }
        if (password.length < 8) {
          return sendJson(res, 400, { error: 'Password must be at least 8 characters.' });
        }
        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existing) {
          return sendJson(res, 409, { error: 'An account with this email already exists.' });
        }
        const settingsRow = db.prepare('SELECT organization_name FROM org_settings WHERE id = 1').get();
        const orgName = settingsRow?.organization_name || 'Leyte Provincial DRRMO';
        const userId = makeId('USR');
        const now = new Date();
        db.prepare(`
          INSERT INTO users (id, email, display_name, role, organization, password_hash, is_active, created_at)
          VALUES (?, ?, ?, 'operator', ?, ?, 1, ?)
        `).run(userId, email, displayName, orgName, hashPassword(password), now.toISOString());

        const token = crypto.randomBytes(32).toString('hex');
        const expires = new Date(now.getTime() + 12 * 60 * 60 * 1000);
        db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
          .run(token, userId, now.toISOString(), expires.toISOString());

        const user = {
          id: userId,
          email,
          displayName,
          role: 'operator',
          organization: orgName,
        };
        writeAuditLog(db, {
          actor: user,
          action: 'auth.register',
          targetType: 'user',
          targetId: userId,
          details: `Registered new operator account (${email})`,
        });

        const cookieParts = [
          `agos_session=${token}`,
          'HttpOnly',
          'SameSite=Lax',
          'Path=/',
          `Max-Age=${12 * 60 * 60}`,
        ];
        if (isProd) cookieParts.push('Secure');

        return sendJson(res, 201, { user }, { 'Set-Cookie': cookieParts.join('; ') });
      }

      if (method === 'POST' && pathname === '/api/auth/google') {
        const body = await readJsonBody(req);
        const credential = String(body.credential || '').trim();
        if (!credential) {
          return sendJson(res, 400, { error: 'Missing Google ID token.' });
        }
        if (!googleClientId) {
          return sendJson(res, 503, {
            error: 'Google Sign-In is not configured on this server yet (set VITE_GOOGLE_CLIENT_ID in .env).',
          });
        }

        const verifyRes = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`
        );
        if (!verifyRes.ok) {
          return sendJson(res, 401, { error: 'Google token verification failed.' });
        }
        const info = await verifyRes.json();
        if (info.aud !== googleClientId) {
          return sendJson(res, 401, { error: 'Google token audience mismatch.' });
        }
        if (info.email_verified !== 'true' && info.email_verified !== true) {
          return sendJson(res, 401, { error: 'Google account email is not verified.' });
        }

        const email = String(info.email || '').trim().toLowerCase().slice(0, 160);
        const displayName = String(info.name || email.split('@')[0] || 'Google Operator').slice(0, 100);
        const now = new Date();
        let userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
        if (userRow && !userRow.is_active) {
          return sendJson(res, 403, { error: 'This operator account has been deactivated.' });
        }
        if (!userRow) {
          const settingsRow = db.prepare('SELECT organization_name FROM org_settings WHERE id = 1').get();
          const orgName = settingsRow?.organization_name || 'Leyte Provincial DRRMO';
          const userId = makeId('USR');
          db.prepare(`
            INSERT INTO users (id, email, display_name, role, organization, password_hash, is_active, created_at)
            VALUES (?, ?, ?, 'operator', ?, ?, 1, ?)
          `).run(
            userId,
            email,
            displayName,
            orgName,
            hashPassword(crypto.randomBytes(24).toString('hex')),
            now.toISOString()
          );
          userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
        }

        const token = crypto.randomBytes(32).toString('hex');
        const expires = new Date(now.getTime() + 12 * 60 * 60 * 1000);
        db.prepare('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
          .run(token, userRow.id, now.toISOString(), expires.toISOString());

        const user = {
          id: userRow.id,
          email: userRow.email,
          displayName: userRow.display_name,
          role: userRow.role,
          organization: userRow.organization,
        };
        writeAuditLog(db, {
          actor: user,
          action: 'auth.google_login',
          targetType: 'session',
          targetId: user.id,
          details: `Signed in with Google (${email})`,
        });

        const cookieParts = [
          `agos_session=${token}`,
          'HttpOnly',
          'SameSite=Lax',
          'Path=/',
          `Max-Age=${12 * 60 * 60}`,
        ];
        if (isProd) cookieParts.push('Secure');

        return sendJson(res, 200, { user }, { 'Set-Cookie': cookieParts.join('; ') });
      }

      if (method === 'POST' && pathname === '/api/auth/logout') {
        const cookies = parseCookies(req.headers.cookie);
        const user = getSessionUser(req);
        if (cookies.agos_session) {
          db.prepare('DELETE FROM sessions WHERE token = ?').run(cookies.agos_session);
        }
        if (user) {
          writeAuditLog(db, {
            actor: user,
            action: 'auth.logout',
            targetType: 'session',
            targetId: user.id,
            details: 'Signed out',
          });
        }
        return sendJson(
          res,
          200,
          { ok: true },
          { 'Set-Cookie': 'agos_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' }
        );
      }

      if (method === 'POST' && pathname === '/api/auth/change-password') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        const body = await readJsonBody(req);
        const currentPassword = String(body.currentPassword || '');
        const newPassword = String(body.newPassword || '');
        if (newPassword.length < 8) {
          return sendJson(res, 400, { error: 'New password must be at least 8 characters long.' });
        }
        const row = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
        if (!row || !verifyPassword(currentPassword, row.password_hash)) {
          return sendJson(res, 400, { error: 'Current password is incorrect.' });
        }
        db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
          hashPassword(newPassword),
          user.id
        );
        writeAuditLog(db, {
          actor: user,
          action: 'auth.change_password',
          targetType: 'user',
          targetId: user.id,
          details: 'Updated own account password',
        });
        return sendJson(res, 200, { ok: true });
      }

      // --- Admin User Management ---
      if (method === 'GET' && pathname === '/api/admin/users') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });
        const users = db.prepare('SELECT * FROM users ORDER BY created_at ASC').all().map(mapUser);
        return sendJson(res, 200, { users });
      }

      if (method === 'POST' && pathname === '/api/admin/users') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });

        const body = await readJsonBody(req);
        const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
        const displayName = String(body.displayName || '').trim().slice(0, 100);
        const role = String(body.role || 'operator');
        const organization = String(body.organization || user.organization).trim().slice(0, 120);
        const password = String(body.password || '');

        if (!email || !email.includes('@')) {
          return sendJson(res, 400, { error: 'A valid operator email is required.' });
        }
        if (!displayName) {
          return sendJson(res, 400, { error: 'Display name is required.' });
        }
        if (!VALID_ROLES.has(role)) {
          return sendJson(res, 400, { error: 'Invalid role. Must be admin, operator, or field_crew.' });
        }
        if (password.length < 8) {
          return sendJson(res, 400, { error: 'Initial password must be at least 8 characters.' });
        }

        const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
        if (existing) {
          return sendJson(res, 409, { error: 'An account with this email already exists.' });
        }

        const id = makeId('USR');
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO users (id, email, display_name, role, organization, password_hash, is_active, created_at)
          VALUES (?, ?, ?, ?, ?, ?, 1, ?)
        `).run(id, email, displayName, role, organization, hashPassword(password), now);

        const created = mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
        writeAuditLog(db, {
          actor: user,
          action: 'user.create',
          targetType: 'user',
          targetId: id,
          details: `Created ${role} account for ${email}`,
        });
        return sendJson(res, 201, { user: created });
      }

      const adminUserMatch = pathname.match(/^\/api\/admin\/users\/([A-Za-z0-9_-]+)$/);
      if (method === 'PATCH' && adminUserMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });

        const targetId = adminUserMatch[1];
        const target = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
        if (!target) return sendJson(res, 404, { error: 'User not found.' });

        const body = await readJsonBody(req);
        const nextRole = body.role !== undefined ? String(body.role) : target.role;
        const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : target.is_active;
        const nextName =
          body.displayName !== undefined
            ? String(body.displayName).trim().slice(0, 100) || target.display_name
            : target.display_name;

        if (!VALID_ROLES.has(nextRole)) {
          return sendJson(res, 400, { error: 'Invalid role.' });
        }
        if (targetId === user.id && (!nextActive || nextRole !== 'admin')) {
          return sendJson(res, 400, { error: 'You cannot deactivate or demote your own active admin account.' });
        }

        let nextPasswordHash = target.password_hash;
        let resetNote = '';
        if (body.resetPassword !== undefined && String(body.resetPassword).length > 0) {
          const pwd = String(body.resetPassword);
          if (pwd.length < 8) {
            return sendJson(res, 400, { error: 'Reset password must be at least 8 characters.' });
          }
          nextPasswordHash = hashPassword(pwd);
          resetNote = ' + password reset';
        }

        db.prepare(`
          UPDATE users SET display_name = ?, role = ?, is_active = ?, password_hash = ?
          WHERE id = ?
        `).run(nextName, nextRole, nextActive, nextPasswordHash, targetId);

        if (!nextActive) {
          db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
        }

        const updated = mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(targetId));
        writeAuditLog(db, {
          actor: user,
          action: 'user.update',
          targetType: 'user',
          targetId,
          details: `${target.email}: role=${nextRole}, active=${Boolean(nextActive)}${resetNote}`,
        });
        return sendJson(res, 200, { user: updated });
      }

      // --- Admin Backup & Full Data Export ---
      if (method === 'GET' && pathname === '/api/admin/backups') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });
        return sendJson(res, 200, { backups: listBackups() });
      }

      if (method === 'POST' && pathname === '/api/admin/backup') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });

        fs.mkdirSync(backupDir, { recursive: true });
        const stamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `agos-backup-${stamp}.db`;
        const destPath = path.join(backupDir, filename);
        const escapedPath = destPath.replace(/'/g, "''");
        db.exec(`VACUUM INTO '${escapedPath}'`);
        const stat = fs.statSync(destPath);

        writeAuditLog(db, {
          actor: user,
          action: 'database.backup',
          targetType: 'database',
          targetId: filename,
          details: `Created atomic SQLite backup (${stat.size} bytes)`,
        });
        return sendJson(res, 201, {
          backup: {
            filename,
            sizeBytes: stat.size,
            createdAtIso: stat.mtime.toISOString(),
          },
          backups: listBackups(),
        });
      }

      if (method === 'GET' && pathname === '/api/admin/export') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') return sendJson(res, 403, { error: 'Admin role required.' });

        const payload = {
          exportedAtIso: new Date().toISOString(),
          exportedBy: user.email,
          schemaVersion: '1.1.0',
          settings: mapSettings(db.prepare('SELECT * FROM org_settings WHERE id = 1').get()),
          users: db.prepare('SELECT * FROM users ORDER BY created_at ASC').all().map(mapUser),
          incidents: db.prepare('SELECT * FROM incidents ORDER BY created_at DESC').all().map(mapIncident),
          scenarios: db.prepare('SELECT * FROM scenarios ORDER BY created_at DESC').all().map(mapScenario),
          shelters: db.prepare('SELECT * FROM shelters ORDER BY id ASC').all().map(mapShelter),
          sensorTelemetry: db.prepare('SELECT * FROM sensor_telemetry ORDER BY recorded_at DESC LIMIT 1000').all().map(mapSensor),
          auditLogs: db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 1000').all().map(mapAudit),
        };
        writeAuditLog(db, {
          actor: user,
          action: 'database.export',
          targetType: 'database',
          targetId: 'json-snapshot',
          details: 'Exported full operational JSON snapshot',
        });
        return sendJson(res, 200, payload, {
          'Content-Disposition': `attachment; filename="agos-export-${new Date().toISOString().slice(0, 10)}.json"`,
        });
      }

      // --- Field Incidents ---
      if (method === 'POST' && pathname === '/api/incidents') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required to log field incidents.' });
        const body = await readJsonBody(req);
        const title = String(body.title || '').trim().slice(0, 140);
        const nodeId = String(body.nodeId || 'N9').trim();
        const category = String(body.category || 'drain_clog');
        const severity = String(body.severity || 'high');
        const clogImpactPct = Math.max(0, Math.min(80, Math.round(Number(body.clogImpactPct ?? 0))));
        const assignedCrew = String(body.assignedCrew || 'Unassigned').trim().slice(0, 100) || 'Unassigned';
        const notes = String(body.notes || '').trim().slice(0, 500);

        if (!title) return sendJson(res, 400, { error: 'Incident title is required.' });
        if (!VALID_NODE_IDS.has(nodeId)) return sendJson(res, 400, { error: 'Invalid catchment nodeId.' });
        if (!VALID_CATEGORIES.has(category)) return sendJson(res, 400, { error: 'Invalid incident category.' });
        if (!VALID_SEVERITIES.has(severity)) return sendJson(res, 400, { error: 'Invalid incident severity.' });

        const id = makeId('INC');
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO incidents (
            id, owner_id, title, node_id, category, severity, status,
            clog_impact_pct, assigned_crew, notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'reported', ?, ?, ?, ?, ?)
        `).run(id, user.id, title, nodeId, category, severity, clogImpactPct, assignedCrew, notes, now, now);

        const created = mapIncident(db.prepare('SELECT * FROM incidents WHERE id = ?').get(id));
        writeAuditLog(db, {
          actor: user,
          action: 'incident.create',
          targetType: 'incident',
          targetId: id,
          details: `${title} @ ${nodeId} (${severity})`,
        });
        broadcast('workspace_update', { type: 'incident_created', incident: created });
        return sendJson(res, 201, { incident: created });
      }

      const dispatchMatch = pathname.match(/^\/api\/incidents\/([A-Za-z0-9_-]+)\/dispatch$/);
      if (method === 'PATCH' && dispatchMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        const id = dispatchMatch[1];
        const existing = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Incident not found.' });

        const body = await readJsonBody(req);
        const assignedCrew = String(body.assignedCrew || 'Rapid Response Crew').trim().slice(0, 100);
        const notes = String(body.notes ?? existing.notes).trim().slice(0, 500);
        const now = new Date().toISOString();
        db.prepare(`
          UPDATE incidents SET status = 'dispatched', assigned_crew = ?, notes = ?, updated_at = ?
          WHERE id = ?
        `).run(assignedCrew, notes, now, id);

        const updated = mapIncident(db.prepare('SELECT * FROM incidents WHERE id = ?').get(id));
        writeAuditLog(db, {
          actor: user,
          action: 'incident.dispatch',
          targetType: 'incident',
          targetId: id,
          details: `Dispatched ${assignedCrew}`,
        });
        broadcast('workspace_update', { type: 'incident_updated', incident: updated });
        return sendJson(res, 200, { incident: updated });
      }

      const clearMatch = pathname.match(/^\/api\/incidents\/([A-Za-z0-9_-]+)\/clear$/);
      if (method === 'PATCH' && clearMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        const id = clearMatch[1];
        const existing = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Incident not found.' });

        const body = await readJsonBody(req);
        const notes = String(body.notes ?? existing.notes).trim().slice(0, 500);
        const now = new Date().toISOString();
        db.prepare(`
          UPDATE incidents SET status = 'cleared', notes = ?, updated_at = ?
          WHERE id = ?
        `).run(notes, now, id);

        const updated = mapIncident(db.prepare('SELECT * FROM incidents WHERE id = ?').get(id));
        writeAuditLog(db, {
          actor: user,
          action: 'incident.clear',
          targetType: 'incident',
          targetId: id,
          details: `Marked cleared: ${existing.title}`,
        });
        broadcast('workspace_update', { type: 'incident_updated', incident: updated });
        return sendJson(res, 200, { incident: updated });
      }

      const delIncMatch = pathname.match(/^\/api\/incidents\/([A-Za-z0-9_-]+)$/);
      if (method === 'DELETE' && delIncMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role === 'field_crew') {
          return sendJson(res, 403, { error: 'Only Admin or Operator roles can delete incident records.' });
        }
        const id = delIncMatch[1];
        const existing = db.prepare('SELECT * FROM incidents WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Incident not found.' });
        db.prepare('DELETE FROM incidents WHERE id = ?').run(id);
        writeAuditLog(db, {
          actor: user,
          action: 'incident.delete',
          targetType: 'incident',
          targetId: id,
          details: `Deleted incident: ${existing.title}`,
        });
        broadcast('workspace_update', { type: 'incident_deleted', id });
        return sendJson(res, 200, { ok: true, id });
      }

      // --- Saved Scenarios ---
      if (method === 'POST' && pathname === '/api/scenarios') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required to save scenarios.' });
        if (user.role === 'field_crew') {
          return sendJson(res, 403, { error: 'Only Admin or Operator roles can save simulation scenarios.' });
        }
        const body = await readJsonBody(req);
        const name = String(body.name || '').trim().slice(0, 120);
        if (!name) return sendJson(res, 400, { error: 'Scenario name is required.' });

        const id = makeId('SC');
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO scenarios (
            id, owner_id, name, rainfall_mm_hr, tide_meters, siltation_pct,
            active_pump_count, peak_discharge_cms, flooded_node_count, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          user.id,
          name,
          Math.max(0, Math.min(250, Number(body.rainfallMmHr ?? 0))),
          Math.max(0, Math.min(5, Number(body.tideMeters ?? 0))),
          Math.max(0, Math.min(80, Number(body.siltationPct ?? 0))),
          Math.max(0, Math.min(10, Math.round(Number(body.activePumpCount ?? 0)))),
          Math.max(0, Number(body.peakDischargeCms ?? 0)),
          Math.max(0, Math.round(Number(body.floodedNodeCount ?? 0))),
          now
        );

        const created = mapScenario(db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id));
        writeAuditLog(db, {
          actor: user,
          action: 'scenario.save',
          targetType: 'scenario',
          targetId: id,
          details: `${name} (${created.rainfallMmHr} mm/hr)`,
        });
        return sendJson(res, 201, { scenario: created });
      }

      const delScMatch = pathname.match(/^\/api\/scenarios\/([A-Za-z0-9_-]+)$/);
      if (method === 'DELETE' && delScMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role === 'field_crew') {
          return sendJson(res, 403, { error: 'Only Admin or Operator roles can delete scenarios.' });
        }
        const id = delScMatch[1];
        const existing = db.prepare('SELECT * FROM scenarios WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Scenario not found.' });
        db.prepare('DELETE FROM scenarios WHERE id = ?').run(id);
        writeAuditLog(db, {
          actor: user,
          action: 'scenario.delete',
          targetType: 'scenario',
          targetId: id,
          details: `Deleted scenario: ${existing.name}`,
        });
        return sendJson(res, 200, { ok: true, id });
      }

      // --- Evacuation Shelters ---
      const shelterMatch = pathname.match(/^\/api\/shelters\/([A-Za-z0-9_-]+)$/);
      if (method === 'PATCH' && shelterMatch) {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required to update shelter capacity.' });
        const id = shelterMatch[1];
        const existing = db.prepare('SELECT * FROM shelters WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Shelter not found.' });

        const body = await readJsonBody(req);
        const occupiedBeds = Math.max(
          0,
          Math.min(existing.capacity, Math.round(Number(body.occupiedBeds ?? existing.occupied_beds)))
        );
        const requestedStatus = String(body.status || existing.status);
        const status = VALID_SHELTER_STATUS.has(requestedStatus)
          ? occupiedBeds >= existing.capacity
            ? 'full'
            : requestedStatus
          : existing.status;
        const now = new Date().toISOString();

        db.prepare('UPDATE shelters SET occupied_beds = ?, status = ?, updated_at = ? WHERE id = ?')
          .run(occupiedBeds, status, now, id);
        const updated = mapShelter(db.prepare('SELECT * FROM shelters WHERE id = ?').get(id));

        writeAuditLog(db, {
          actor: user,
          action: 'shelter.update',
          targetType: 'shelter',
          targetId: id,
          details: `${existing.name}: ${occupiedBeds}/${existing.capacity} beds (${status})`,
        });
        broadcast('workspace_update', { type: 'shelter_updated', shelter: updated });
        return sendJson(res, 200, { shelter: updated });
      }

      // --- White-Label Branding Settings ---
      if (method === 'GET' && pathname === '/api/settings') {
        const row = db.prepare('SELECT * FROM org_settings WHERE id = 1').get();
        return sendJson(res, 200, { settings: mapSettings(row) });
      }

      if (method === 'PUT' && pathname === '/api/settings') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Admin role required to update organization branding.' });
        }
        const body = await readJsonBody(req);
        const current = db.prepare('SELECT * FROM org_settings WHERE id = 1').get();
        const organizationName = String(body.organizationName ?? current.organization_name).trim().slice(0, 120) || current.organization_name;
        const systemTitle = String(body.systemTitle ?? current.system_title).trim().slice(0, 40) || current.system_title;
        const systemSubtitle = String(body.systemSubtitle ?? current.system_subtitle).trim().slice(0, 120) || current.system_subtitle;
        const emergencyHotline = String(body.emergencyHotline ?? current.emergency_hotline).trim().slice(0, 80) || current.emergency_hotline;
        const contactEmail = String(body.contactEmail ?? current.contact_email).trim().slice(0, 120) || current.contact_email;
        const defaultBasinLabel = String(body.defaultBasinLabel ?? current.default_basin_label).trim().slice(0, 100) || current.default_basin_label;
        const now = new Date().toISOString();

        db.prepare(`
          UPDATE org_settings
          SET organization_name = ?, system_title = ?, system_subtitle = ?,
              emergency_hotline = ?, contact_email = ?, default_basin_label = ?, updated_at = ?
          WHERE id = 1
        `).run(organizationName, systemTitle, systemSubtitle, emergencyHotline, contactEmail, defaultBasinLabel, now);

        const updated = mapSettings(db.prepare('SELECT * FROM org_settings WHERE id = 1').get());
        writeAuditLog(db, {
          actor: user,
          action: 'settings.update',
          targetType: 'org_settings',
          targetId: '1',
          details: `Updated branding to ${organizationName} (${systemTitle})`,
        });
        broadcast('workspace_update', { type: 'settings_updated', settings: updated });
        return sendJson(res, 200, { settings: updated });
      }

      // --- Audit Logs ---
      if (method === 'GET' && pathname === '/api/audit-logs') {
        const user = getSessionUser(req);
        if (!user) return sendJson(res, 401, { error: 'Sign in required.' });
        if (user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Admin role required to inspect audit trail.' });
        }
        const logs = db
          .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 100')
          .all()
          .map(mapAudit);
        return sendJson(res, 200, { logs });
      }

      // --- IoT Sensor Telemetry ---
      if (method === 'GET' && pathname === '/api/sensors/latest') {
        const sensors = db
          .prepare('SELECT * FROM sensor_telemetry ORDER BY recorded_at DESC LIMIT 20')
          .all()
          .map(mapSensor);
        return sendJson(res, 200, { sensors });
      }

      if (method === 'POST' && pathname === '/api/sensors/telemetry') {
        const providedKey = String(req.headers['x-sensor-key'] || '');
        const user = getSessionUser(req);
        const authorizedByKey =
          providedKey.length === sensorKey.length &&
          crypto.timingSafeEqual(Buffer.from(providedKey), Buffer.from(sensorKey));
        const authorizedByRole = user && (user.role === 'admin' || user.role === 'operator');

        if (!authorizedByKey && !authorizedByRole) {
          return sendJson(res, 401, { error: 'Invalid X-Sensor-Key or operator session required.' });
        }

        const body = await readJsonBody(req);
        const deviceId = String(body.deviceId || 'ESP32-AGOS-N9').trim().slice(0, 64);
        const nodeId = String(body.nodeId || 'N9').trim();
        if (!VALID_NODE_IDS.has(nodeId)) {
          return sendJson(res, 400, { error: 'Invalid nodeId for sensor telemetry.' });
        }
        const rainfallMmHr = Math.max(0, Math.min(250, Number(body.rainfallMmHr ?? 0)));
        const waterDepthM = Math.max(0, Math.min(10, Number(body.waterDepthM ?? 0)));
        const tideMeters = Math.max(0, Math.min(5, Number(body.tideMeters ?? 1.0)));
        const batteryPct = Math.max(0, Math.min(100, Math.round(Number(body.batteryPct ?? 95))));
        const signalRssi = Math.max(-120, Math.min(-20, Math.round(Number(body.signalRssi ?? -65))));
        const status =
          waterDepthM >= 0.6 || rainfallMmHr >= 80
            ? 'critical'
            : waterDepthM >= 0.25 || rainfallMmHr >= 40
              ? 'advisory'
              : 'nominal';

        const id = makeId('TEL');
        const now = new Date().toISOString();
        db.prepare(`
          INSERT INTO sensor_telemetry (
            id, device_id, node_id, rainfall_mm_hr, water_depth_m, tide_meters,
            battery_pct, signal_rssi, status, recorded_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(id, deviceId, nodeId, rainfallMmHr, waterDepthM, tideMeters, batteryPct, signalRssi, status, now);

        const reading = mapSensor(db.prepare('SELECT * FROM sensor_telemetry WHERE id = ?').get(id));
        if (status === 'critical') {
          writeAuditLog(db, {
            actor: user ?? { id: null, email: `${deviceId}@iot.agos.local`, role: 'sensor' },
            action: 'sensor.critical_alert',
            targetType: 'sensor',
            targetId: deviceId,
            details: `${nodeId}: ${rainfallMmHr} mm/hr, depth ${waterDepthM.toFixed(2)} m`,
          });
        }
        broadcast('sensor_update', { reading });
        return sendJson(res, 201, { reading });
      }

      if (pathname.startsWith('/api/')) {
        return sendJson(res, 404, { error: 'API route not found.' });
      }

      return serveStatic(req, res, pathname);
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        return sendJson(res, 413, { error: 'Request payload too large.' });
      }
      if (err instanceof Error && err.message === 'INVALID_JSON') {
        return sendJson(res, 400, { error: 'Invalid JSON request body.' });
      }
      console.error('[AGOS Server Error]', err);
      return sendJson(res, 500, { error: 'Internal server error.' });
    }
  });

  server.on('close', () => {
    clearInterval(maintenanceTimer);
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    db.close();
  });

  return { server, db };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  const port = Number(process.env.PORT || 3001);
  const { server } = createAgosServer();
  server.listen(port, () => {
    console.log(`AGOS Full-Stack Server listening on http://localhost:${port}`);
  });
}
