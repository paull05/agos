import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { createAgosServer } from '../server/index.mjs';

async function startTestServer(extraOptions = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agos-test-'));
  const { server } = createAgosServer({
    dbPath: path.join(tmpDir, 'agos.db'),
    backupDir: path.join(tmpDir, 'backups'),
    sensorKey: 'test-sensor-key-123456',
    ...extraOptions,
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { server, baseUrl, tmpDir };
}

async function login(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const setCookie = res.headers.get('set-cookie');
  assert.ok(setCookie && setCookie.includes('agos_session='));
  const cookie = setCookie.split(';')[0];
  const data = await res.json();
  return { cookie, user: data.user };
}

test('Production mode refuses default demo sensor key', () => {
  assert.throws(
    () =>
      createAgosServer({
        nodeEnv: 'production',
        dbPath: ':memory:',
        sensorKey: 'agos-demo-sensor-key-2026',
      }),
    /SECURITY_CONFIG_ERROR/
  );
});

test('AGOS Full-Stack API: RBAC, CSRF guard, user management, password change, backup, export, IoT, audit', async () => {
  const { server, baseUrl, tmpDir } = await startTestServer();
  try {
    // 1. Health & bootstrap
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');

    const bootRes = await fetch(`${baseUrl}/api/bootstrap`);
    assert.equal(bootRes.status, 200);
    const boot = await bootRes.json();
    assert.equal(boot.user, null);
    assert.equal(boot.demoMode, true);
    assert.ok(boot.incidents.length >= 2);
    assert.ok(boot.shelters.length === 4);

    // 2. CSRF cross-origin guard rejects foreign Origin header
    const csrfRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil-attacker.example',
      },
      body: JSON.stringify({ email: 'admin@agos.local', password: 'Admin1234!' }),
    });
    assert.equal(csrfRes.status, 403);

    // 2.5 Self-service Sign Up (/api/auth/register)
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName: 'Maria Clara',
        email: 'maria@leyte.gov.ph',
        password: 'Password123!',
      }),
    });
    assert.equal(regRes.status, 201);
    const regData = await regRes.json();
    assert.equal(regData.user.role, 'operator');

    // 3. Field crew login & RBAC enforcement
    const crew = await login(baseUrl, 'crew@agos.local', 'Crew1234!');
    assert.equal(crew.user.role, 'field_crew');

    const crewUsersRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: crew.cookie },
    });
    assert.equal(crewUsersRes.status, 403);

    // Field crew CAN log and dispatch an incident
    const createIncRes = await fetch(`${baseUrl}/api/incidents`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: crew.cookie },
      body: JSON.stringify({
        title: 'Blocked outfall screen',
        nodeId: 'N14',
        category: 'drain_clog',
        severity: 'critical',
        clogImpactPct: 35,
        assignedCrew: 'Team Alpha',
        notes: 'Debris accumulation reported.',
      }),
    });
    assert.equal(createIncRes.status, 201);
    const { incident } = await createIncRes.json();

    const dispatchRes = await fetch(`${baseUrl}/api/incidents/${incident.id}/dispatch`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: crew.cookie },
      body: JSON.stringify({ assignedCrew: 'Team Bravo', notes: 'En route.' }),
    });
    assert.equal(dispatchRes.status, 200);
    assert.equal((await dispatchRes.json()).incident.status, 'dispatched');

    // 4. Admin login: user creation, self-service password change, deactivation
    const admin = await login(baseUrl, 'admin@agos.local', 'Admin1234!');

    const createUserRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
      body: JSON.stringify({
        email: 'newstaff@pasig.gov.ph',
        displayName: 'Engr. Carlo Reyes',
        role: 'operator',
        password: 'InitialPassword99!',
      }),
    });
    assert.equal(createUserRes.status, 201);
    const newStaff = (await createUserRes.json()).user;
    assert.equal(newStaff.isActive, true);

    // New staff signs in & changes own password
    const staffSession = await login(baseUrl, 'newstaff@pasig.gov.ph', 'InitialPassword99!');
    const chgPwdRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: staffSession.cookie },
      body: JSON.stringify({
        currentPassword: 'InitialPassword99!',
        newPassword: 'UpdatedPassword99!',
      }),
    });
    assert.equal(chgPwdRes.status, 200);

    // Admin deactivates new staff -> existing session revoked & login blocked
    const disableRes = await fetch(`${baseUrl}/api/admin/users/${newStaff.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
      body: JSON.stringify({ isActive: false }),
    });
    assert.equal(disableRes.status, 200);

    const blockedLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'newstaff@pasig.gov.ph', password: 'UpdatedPassword99!' }),
    });
    assert.equal(blockedLogin.status, 403);

    // 5. White-label branding, atomic SQLite backup, full JSON export
    const brandRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: admin.cookie },
      body: JSON.stringify({
        organizationName: 'Pasig City DRRMO',
        systemTitle: 'AGOS Pasig',
      }),
    });
    assert.equal(brandRes.status, 200);

    const backupRes = await fetch(`${baseUrl}/api/admin/backup`, {
      method: 'POST',
      headers: { Cookie: admin.cookie },
    });
    assert.equal(backupRes.status, 201);
    const backupData = await backupRes.json();
    assert.ok(backupData.backup.sizeBytes > 0);
    assert.ok(fs.existsSync(path.join(tmpDir, 'backups', backupData.backup.filename)));

    const exportRes = await fetch(`${baseUrl}/api/admin/export`, {
      headers: { Cookie: admin.cookie },
    });
    assert.equal(exportRes.status, 200);
    const exportJson = await exportRes.json();
    assert.equal(exportJson.settings.organizationName, 'Pasig City DRRMO');
    assert.ok(Array.isArray(exportJson.users) && exportJson.users.length >= 4);
    assert.ok(exportJson.users.every((u) => u.password_hash === undefined));

    // 6. IoT Sensor Telemetry Ingest via X-Sensor-Key
    const sensorRes = await fetch(`${baseUrl}/api/sensors/telemetry`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Sensor-Key': 'test-sensor-key-123456' },
      body: JSON.stringify({
        deviceId: 'ESP32-AGOS-N9',
        nodeId: 'N9',
        rainfallMmHr: 105,
        waterDepthM: 0.91,
        tideMeters: 1.9,
        batteryPct: 90,
        signalRssi: -63,
      }),
    });
    assert.equal(sensorRes.status, 201);
    assert.equal((await sensorRes.json()).reading.status, 'critical');

    // 7. Audit logs verify governance actions
    const auditRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { Cookie: admin.cookie },
    });
    assert.equal(auditRes.status, 200);
    const { logs } = await auditRes.json();
    assert.ok(logs.some((l) => l.action === 'user.create'));
    assert.ok(logs.some((l) => l.action === 'database.backup'));
    assert.ok(logs.some((l) => l.action === 'database.export'));
    assert.ok(logs.some((l) => l.action === 'sensor.critical_alert'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
