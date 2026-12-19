import type {
  EvacuationShelter,
  FieldIncident,
  IncidentCategory,
  IncidentSeverity,
  SavedScenario,
} from '../types/agos';

export type UserRole = 'admin' | 'operator' | 'field_crew';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  organization: string;
}

export interface ManagedUser extends AuthUser {
  isActive: boolean;
  createdAtIso: string;
}

export interface OrgSettings {
  organizationName: string;
  systemTitle: string;
  systemSubtitle: string;
  emergencyHotline: string;
  contactEmail: string;
  defaultBasinLabel: string;
  updatedAtIso: string;
}

export interface SensorReading {
  id: string;
  deviceId: string;
  nodeId: string;
  rainfallMmHr: number;
  waterDepthM: number;
  tideMeters: number;
  batteryPct: number;
  signalRssi: number;
  status: 'nominal' | 'advisory' | 'critical';
  recordedAtIso: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string | null;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: string;
  createdAtIso: string;
}

export interface BackupEntry {
  filename: string;
  sizeBytes: number;
  createdAtIso: string;
}

export interface NewIncidentInput {
  title: string;
  nodeId: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  clogImpactPct: number;
  assignedCrew: string;
  notes: string;
}

export interface BootstrapResponse {
  user: AuthUser | null;
  demoMode: boolean;
  googleClientId?: string;
  settings: OrgSettings;
  incidents: FieldIncident[];
  scenarios: SavedScenario[];
  shelters: EvacuationShelter[];
  sensors: SensorReading[];
}

export const DEFAULT_ORG_SETTINGS: OrgSettings = {
  organizationName: 'Leyte Provincial DRRMO',
  systemTitle: 'AGOS',
  systemSubtitle: 'Urban Flood & Drainage Digital Twin',
  emergencyHotline: '(053) 832-3192 / 911',
  contactEmail: 'operations@leyte-agos.local',
  defaultBasinLabel: 'Leyte — Tacloban–Palo Basin',
  updatedAtIso: new Date().toISOString(),
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
    ...init,
  });
  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiError('Unexpected non-JSON response from server.', res.status);
    }
  }
  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export async function fetchBootstrap(): Promise<BootstrapResponse> {
  return requestJson<BootstrapResponse>('/api/bootstrap');
}

export async function loginOperator(email: string, password: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
  return data.user;
}

export async function registerOperator(
  displayName: string,
  email: string,
  password: string
): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ displayName, email, password }),
  });
  return data.user;
}

export async function loginWithGoogleApi(credential: string): Promise<AuthUser> {
  const data = await requestJson<{ user: AuthUser }>('/api/auth/google', {
    method: 'POST',
    body: JSON.stringify({ credential }),
  });
  return data.user;
}

export async function logoutOperator(): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/auth/logout', { method: 'POST' });
}

export async function changePasswordApi(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await requestJson<{ ok: boolean }>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export async function fetchAdminUsersApi(): Promise<ManagedUser[]> {
  const data = await requestJson<{ users: ManagedUser[] }>('/api/admin/users');
  return data.users;
}

export async function createAdminUserApi(payload: {
  email: string;
  displayName: string;
  role: UserRole;
  organization?: string;
  password: string;
}): Promise<ManagedUser> {
  const data = await requestJson<{ user: ManagedUser }>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.user;
}

export async function updateAdminUserApi(
  id: string,
  patch: {
    displayName?: string;
    role?: UserRole;
    isActive?: boolean;
    resetPassword?: string;
  }
): Promise<ManagedUser> {
  const data = await requestJson<{ user: ManagedUser }>(
    `/api/admin/users/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
  return data.user;
}

export async function fetchBackupsApi(): Promise<BackupEntry[]> {
  const data = await requestJson<{ backups: BackupEntry[] }>('/api/admin/backups');
  return data.backups;
}

export async function createBackupApi(): Promise<{ backup: BackupEntry; backups: BackupEntry[] }> {
  return requestJson<{ backup: BackupEntry; backups: BackupEntry[] }>('/api/admin/backup', {
    method: 'POST',
  });
}

export async function createIncidentApi(input: NewIncidentInput): Promise<FieldIncident> {
  const data = await requestJson<{ incident: FieldIncident }>('/api/incidents', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.incident;
}

export async function dispatchIncidentApi(
  id: string,
  assignedCrew: string,
  notes: string
): Promise<FieldIncident> {
  const data = await requestJson<{ incident: FieldIncident }>(
    `/api/incidents/${encodeURIComponent(id)}/dispatch`,
    {
      method: 'PATCH',
      body: JSON.stringify({ assignedCrew, notes }),
    }
  );
  return data.incident;
}

export async function clearIncidentApi(id: string, notes: string): Promise<FieldIncident> {
  const data = await requestJson<{ incident: FieldIncident }>(
    `/api/incidents/${encodeURIComponent(id)}/clear`,
    {
      method: 'PATCH',
      body: JSON.stringify({ notes }),
    }
  );
  return data.incident;
}

export async function deleteIncidentApi(id: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/incidents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function saveScenarioApi(payload: {
  name: string;
  rainfallMmHr: number;
  tideMeters: number;
  siltationPct: number;
  activePumpCount: number;
  peakDischargeCms: number;
  floodedNodeCount: number;
}): Promise<SavedScenario> {
  const data = await requestJson<{ scenario: SavedScenario }>('/api/scenarios', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.scenario;
}

export async function deleteScenarioApi(id: string): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/scenarios/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function updateShelterApi(
  id: string,
  occupiedBeds: number,
  status: EvacuationShelter['status']
): Promise<EvacuationShelter> {
  const data = await requestJson<{ shelter: EvacuationShelter }>(
    `/api/shelters/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ occupiedBeds, status }),
    }
  );
  return data.shelter;
}

export async function updateOrgSettingsApi(
  patch: Partial<OrgSettings>
): Promise<OrgSettings> {
  const data = await requestJson<{ settings: OrgSettings }>('/api/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  return data.settings;
}

export async function fetchAuditLogsApi(): Promise<AuditLogEntry[]> {
  const data = await requestJson<{ logs: AuditLogEntry[] }>('/api/audit-logs');
  return data.logs;
}

export async function sendSimulatedSensorTelemetry(payload: {
  deviceId: string;
  nodeId: string;
  rainfallMmHr: number;
  waterDepthM: number;
  tideMeters: number;
  batteryPct: number;
  signalRssi: number;
}): Promise<SensorReading> {
  const data = await requestJson<{ reading: SensorReading }>('/api/sensors/telemetry', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return data.reading;
}
