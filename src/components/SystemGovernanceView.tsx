import React, { useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Radio,
  RefreshCw,
  Shield,
  Sliders,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import type {
  AuditLogEntry,
  AuthUser,
  BackupEntry,
  ManagedUser,
  OrgSettings,
  SensorReading,
  UserRole,
} from '../services/agosApi';
import {
  changePasswordApi,
  createAdminUserApi,
  createBackupApi,
  fetchAdminUsersApi,
  fetchAuditLogsApi,
  fetchBackupsApi,
  updateAdminUserApi,
} from '../services/agosApi';

interface Props {
  user: AuthUser | null;
  backendConnected: boolean;
  settings: OrgSettings;
  sensors: SensorReading[];
  onSaveSettings: (patch: Partial<OrgSettings>) => Promise<void>;
  onSimulateSensorSurge: () => Promise<void>;
  onApplySensorToTwin: (reading: SensorReading) => void;
  onOpenAuth: () => void;
}

export const SystemGovernanceView: React.FC<Props> = ({
  user,
  backendConnected,
  settings,
  sensors,
  onSaveSettings,
  onSimulateSensorSurge,
  onApplySensorToTwin,
  onOpenAuth,
}) => {
  const [form, setForm] = useState<OrgSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [simBusy, setSimBusy] = useState(false);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const [managedUsers, setManagedUsers] = useState<ManagedUser[]>([]);
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('operator');
  const [newUserPass, setNewUserPass] = useState('');
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [userBusy, setUserBusy] = useState(false);

  const [currentPwd, setCurrentPwd] = useState('');
  const [nextPwd, setNextPwd] = useState('');
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdBusy, setPwdBusy] = useState(false);

  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [backupBusy, setBackupBusy] = useState(false);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);
  const [section, setSection] = useState<'iot' | 'users' | 'branding' | 'audit'>('iot');

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const isAdmin = user?.role === 'admin';
  const canIngestSensor = user?.role === 'admin' || user?.role === 'operator';

  const loadAdminData = async () => {
    if (!backendConnected || !isAdmin) {
      setAuditLogs([]);
      setManagedUsers([]);
      setBackups([]);
      return;
    }
    setAuditLoading(true);
    try {
      const [logs, users, bks] = await Promise.all([
        fetchAuditLogsApi(),
        fetchAdminUsersApi(),
        fetchBackupsApi(),
      ]);
      setAuditLogs(logs);
      setManagedUsers(users);
      setBackups(bks);
    } catch {
      // ignore
    } finally {
      setAuditLoading(false);
    }
  };

  useEffect(() => {
    void loadAdminData();
  }, [backendConnected, user?.id, user?.role]);

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveMessage(null);
    try {
      await onSaveSettings({
        organizationName: form.organizationName,
        systemTitle: form.systemTitle,
        systemSubtitle: form.systemSubtitle,
        emergencyHotline: form.emergencyHotline,
        contactEmail: form.contactEmail,
        defaultBasinLabel: form.defaultBasinLabel,
      });
      setSaveMessage('Organization branding saved to SQLite database.');
      void loadAdminData();
    } catch (err) {
      setSaveMessage(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTriggerSurge = async () => {
    setSimBusy(true);
    try {
      await onSimulateSensorSurge();
      void loadAdminData();
    } finally {
      setSimBusy(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserBusy(true);
    setUserMsg(null);
    try {
      const created = await createAdminUserApi({
        email: newUserEmail,
        displayName: newUserName,
        role: newUserRole,
        organization: settings.organizationName,
        password: newUserPass,
      });
      setManagedUsers((prev) => [...prev, created]);
      setNewUserEmail('');
      setNewUserName('');
      setNewUserPass('');
      setUserMsg(`Created ${created.role} account for ${created.email}.`);
      void loadAdminData();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'Failed to create account.');
    } finally {
      setUserBusy(false);
    }
  };

  const handleToggleUserActive = async (target: ManagedUser) => {
    setUserMsg(null);
    try {
      const updated = await updateAdminUserApi(target.id, { isActive: !target.isActive });
      setManagedUsers((prev) => prev.map((u) => (u.id === target.id ? updated : u)));
      setUserMsg(
        `${updated.email} is now ${updated.isActive ? 'active' : 'deactivated (sessions revoked)'}.`
      );
      void loadAdminData();
    } catch (err) {
      setUserMsg(err instanceof Error ? err.message : 'Failed to update account.');
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdBusy(true);
    setPwdMsg(null);
    try {
      await changePasswordApi(currentPwd, nextPwd);
      setCurrentPwd('');
      setNextPwd('');
      setPwdMsg('Password updated successfully.');
      void loadAdminData();
    } catch (err) {
      setPwdMsg(err instanceof Error ? err.message : 'Unable to update password.');
    } finally {
      setPwdBusy(false);
    }
  };

  const handleCreateBackup = async () => {
    setBackupBusy(true);
    setBackupMsg(null);
    try {
      const res = await createBackupApi();
      setBackups(res.backups);
      setBackupMsg(
        `Saved atomic SQLite backup: ${res.backup.filename} (${Math.round(res.backup.sizeBytes / 1024)} KB)`
      );
      void loadAdminData();
    } catch (err) {
      setBackupMsg(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBackupBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:h-full lg:overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3.5 shrink-0">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            System &amp; IoT
          </h1>
          <div className="inline-flex items-center p-0.5 bg-[#141417] rounded-lg border border-white/[0.08] text-xs">
            {(
              [
                ['iot', 'IoT Sensors'],
                ['users', 'Users & Security'],
                ['branding', 'Branding & Backups'],
                ['audit', 'Audit Log'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSection(key)}
                className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  section === key
                    ? 'bg-white text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-mono border ${
              backendConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                backendConnected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {backendConnected ? 'SQLite API Online' : 'Static Fallback Mode'}
          </span>
          {!user && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>
      </div>

      {/* Live IoT Flood & Rain Sensor Telemetry */}
      {section === 'iot' && (
      <section className="rounded-2xl bg-[#111114] border border-white/[0.07] p-5 space-y-4 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Radio className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-white">IoT Sensor Feed</h2>
          </div>

          <button
            type="button"
            disabled={!canIngestSensor || simBusy}
            onClick={handleTriggerSurge}
            title={canIngestSensor ? 'Send simulated typhoon sensor packet' : 'Sign in as Admin or Operator'}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{simBusy ? 'Streaming...' : 'Simulate Typhoon Sensor Surge'}</span>
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] text-[10px] font-mono uppercase tracking-wider text-zinc-500">
                <th className="py-2 pr-3">Device</th>
                <th className="py-2 px-3">Node</th>
                <th className="py-2 px-3">Rain (mm/hr)</th>
                <th className="py-2 px-3">Depth (m)</th>
                <th className="py-2 px-3">Tide (m)</th>
                <th className="py-2 px-3">Health</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 pl-3 text-right">Twin Sync</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {sensors.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-6 text-center text-zinc-500">
                    No sensor readings yet. Run <code className="font-mono">npm run sensor:simulate</code> or click Simulate above.
                  </td>
                </tr>
              ) : (
                sensors.slice(0, 6).map((s) => (
                  <tr key={s.id} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-mono text-zinc-200">{s.deviceId}</td>
                    <td className="py-2.5 px-3 font-mono text-zinc-300">{s.nodeId}</td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-white">
                      {s.rainfallMmHr.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-zinc-200">
                      {s.waterDepthM.toFixed(2)} m
                    </td>
                    <td className="py-2.5 px-3 font-mono tabular-nums text-zinc-400">
                      {s.tideMeters.toFixed(2)} m
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-zinc-400">
                      {s.batteryPct}% · {s.signalRssi} dBm
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-mono uppercase ${
                          s.status === 'critical'
                            ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                            : s.status === 'advisory'
                              ? 'bg-amber-500/15 text-amber-200 border border-amber-500/30'
                              : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onApplySensorToTwin(s)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1B1B20] border border-white/[0.1] text-[11px] text-zinc-200 hover:text-white hover:border-white/25 cursor-pointer"
                      >
                        <Activity className="w-3 h-3" aria-hidden="true" />
                        <span>Apply to Twin</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
      )}

      {/* Staff Access Control + Self-Service Password */}
      {section === 'users' && (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto items-start">
        {/* Staff & RBAC User Management */}
        <section className="rounded-2xl bg-[#111114] border border-white/[0.07] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Users className="w-4 h-4 text-zinc-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Users &amp; Roles</h2>
            </div>
          </div>

          {!isAdmin || !backendConnected ? (
            <div className="rounded-xl bg-[#0B0B0D] border border-white/[0.06] p-5 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                Sign in as <span className="text-white font-medium">DRRMO Admin</span> with the SQLite backend online to manage staff accounts.
              </p>
              {!user && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3.5 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer"
                >
                  Sign In
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                {managedUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#0B0B0D] border border-white/[0.06] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-white truncate">
                          {u.displayName}
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-300">
                          {u.role}
                        </span>
                        {!u.isActive && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300">
                            disabled
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] font-mono text-zinc-500 truncate">{u.email}</div>
                    </div>
                    {u.id !== user.id && (
                      <button
                        type="button"
                        onClick={() => void handleToggleUserActive(u)}
                        className="px-2.5 py-1 rounded-lg bg-[#1A1A1F] border border-white/[0.1] text-[11px] text-zinc-300 hover:text-white cursor-pointer shrink-0"
                      >
                        {u.isActive ? 'Disable' : 'Re-enable'}
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <form onSubmit={handleCreateUser} className="pt-3 border-t border-white/[0.06] space-y-2.5">
                <div className="text-[11px] font-medium text-zinc-300 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                  <span>Add Staff Account</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="Full Name"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                  />
                  <input
                    type="email"
                    required
                    placeholder="email@lgu.gov.ph"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                  >
                    <option value="operator">Operator</option>
                    <option value="field_crew">Field Crew</option>
                    <option value="admin">Admin</option>
                  </select>
                  <input
                    type="password"
                    required
                    minLength={8}
                    placeholder="Initial password (8+ chars)"
                    value={newUserPass}
                    onChange={(e) => setNewUserPass(e.target.value)}
                    className="px-3 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={userBusy}
                    className="px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                  >
                    {userBusy ? 'Creating...' : 'Create User'}
                  </button>
                </div>
                {userMsg && <div className="text-[11px] text-emerald-300">{userMsg}</div>}
              </form>
            </div>
          )}
        </section>

        {/* Database Backup, Export & Self-Service Password */}
        <section className="rounded-2xl bg-[#111114] border border-white/[0.07] p-5 space-y-5">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <Database className="w-4 h-4 text-zinc-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Backups &amp; Export</h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!isAdmin || !backendConnected || backupBusy}
                onClick={handleCreateBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{backupBusy ? 'Backing up...' : 'Create SQLite Backup'}</span>
              </button>

              {isAdmin && backendConnected && (
                <a
                  href="/api/admin/export"
                  download
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1A1A1F] border border-white/[0.1] text-xs font-medium text-zinc-200 hover:text-white hover:border-white/25"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export Full JSON</span>
                </a>
              )}
            </div>

            {backupMsg && <div className="text-[11px] text-emerald-300">{backupMsg}</div>}

            {isAdmin && backups.length > 0 && (
              <div className="rounded-xl bg-[#0B0B0D] border border-white/[0.06] p-2.5 space-y-1 max-h-28 overflow-y-auto">
                {backups.slice(0, 5).map((b) => (
                  <div
                    key={b.filename}
                    className="flex items-center justify-between text-[11px] font-mono text-zinc-400"
                  >
                    <span className="truncate text-zinc-200">{b.filename}</span>
                    <span className="shrink-0 ml-2">{Math.round(b.sizeBytes / 1024)} KB</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {user && backendConnected && (
            <form
              onSubmit={handleChangeOwnPassword}
              className="pt-4 border-t border-white/[0.06] space-y-2.5"
            >
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <KeyRound className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                <span>Change My Password ({user.email})</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="password"
                  required
                  placeholder="Current password"
                  value={currentPwd}
                  onChange={(e) => setCurrentPwd(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="New password (8+ chars)"
                  value={nextPwd}
                  onChange={(e) => setNextPwd(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={pwdBusy}
                  className="px-3 py-1.5 rounded-lg bg-[#1C1C22] border border-white/[0.12] text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50 cursor-pointer"
                >
                  {pwdBusy ? 'Updating...' : 'Update Password'}
                </button>
              </div>
              {pwdMsg && <div className="text-[11px] text-emerald-300">{pwdMsg}</div>}
            </form>
          )}
        </section>
      </div>
      )}

      {/* White-Label Branding + Governance Audit Trail */}
      {section === 'branding' && (
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto items-start">
        <section className="rounded-2xl bg-[#111114] border border-white/[0.07] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-4 h-4 text-zinc-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Organization Branding</h2>
            </div>
            <Sliders className="w-4 h-4 text-zinc-500" aria-hidden="true" />
          </div>

          <form onSubmit={handleSaveBranding} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Organization / LGU Name
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.organizationName}
                  onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  System Brand Title
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.systemTitle}
                  onChange={(e) => setForm({ ...form, systemTitle: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white disabled:opacity-50"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                System Subtitle
              </label>
              <input
                type="text"
                disabled={!isAdmin}
                value={form.systemSubtitle}
                onChange={(e) => setForm({ ...form, systemSubtitle: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white disabled:opacity-50"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Emergency Hotline
                </label>
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={form.emergencyHotline}
                  onChange={(e) => setForm({ ...form, emergencyHotline: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">
                  Operations Contact Email
                </label>
                <input
                  type="email"
                  disabled={!isAdmin}
                  value={form.contactEmail}
                  onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0B0B0D] border border-white/[0.1] text-xs text-white disabled:opacity-50"
                />
              </div>
            </div>

            {saveMessage && (
              <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 rounded-lg">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{saveMessage}</span>
              </div>
            )}

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11px] text-zinc-500">
                {isAdmin
                  ? 'Admin privileges active.'
                  : 'Sign in as DRRMO Admin to edit branding.'}
              </span>
              <button
                type="submit"
                disabled={!isAdmin || saving}
                className="px-4 py-2 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 disabled:opacity-40 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save Branding'}
              </button>
            </div>
          </form>
        </section>

        {/* Governance Audit Trail */}
      </div>
      )}

      {section === 'audit' && (
        <section className="rounded-2xl bg-[#111114] border border-white/[0.07] p-5 space-y-4 lg:flex-1 lg:min-h-0 lg:flex lg:flex-col">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <Shield className="w-4 h-4 text-zinc-300" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-white">Audit Log</h2>
            </div>
            {isAdmin && backendConnected && (
              <button
                type="button"
                onClick={() => void loadAdminData()}
                disabled={auditLoading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#1A1A1F] border border-white/[0.08] text-[11px] text-zinc-300 hover:text-white cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${auditLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>Refresh</span>
              </button>
            )}
          </div>

          {!isAdmin ? (
            <div className="rounded-xl bg-[#0B0B0D] border border-white/[0.06] p-6 text-center space-y-2">
              <p className="text-xs text-zinc-400">
                Audit logs are restricted to <span className="text-white font-medium">DRRMO Admin</span> accounts.
              </p>
              <button
                type="button"
                onClick={onOpenAuth}
                className="px-3.5 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold hover:bg-zinc-200 cursor-pointer"
              >
                Sign In as Admin
              </button>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {auditLogs.length === 0 ? (
                <div className="text-xs text-zinc-500 py-6 text-center">
                  No audit events recorded yet.
                </div>
              ) : (
                auditLogs.slice(0, 25).map((log) => (
                  <div
                    key={log.id}
                    className="rounded-xl bg-[#0B0B0D] border border-white/[0.06] px-3 py-2.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] text-white">{log.action}</span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/[0.06] text-zinc-400">
                          {log.actorRole}
                        </span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400 truncate">{log.details}</p>
                      <div className="mt-0.5 text-[10px] font-mono text-zinc-600">
                        {log.actorEmail}
                      </div>
                    </div>
                    <span className="text-[10px] font-mono text-zinc-500 shrink-0 tabular-nums">
                      {new Date(log.createdAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
