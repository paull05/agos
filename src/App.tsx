import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronsUpDown,
  Download,
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Menu,
  Printer,
  Route,
  Shield,
  Wrench,
  X,
} from 'lucide-react';
import {
  CATCHMENT_NODES,
  DEFAULT_SIMULATION_PARAMS,
  INITIAL_SHELTERS,
  SEED_INCIDENTS,
  SEED_SCENARIOS,
  STORM_PRESETS,
} from './engine/catchmentData';
import { computeStormParamsAtHour, runCatchmentSimulation } from './engine/hydrology';
import {
  DEFAULT_BASIN_LOCATION,
  type GeoLocationAnchor,
} from './engine/geoProjection';
import type { StylizedTwinMode } from './components/CatchmentTwinCanvas';
import type {
  EvacuationShelter,
  FieldIncident,
  SavedScenario,
  SimulationParams,
} from './types/agos';
import {
  ApiError,
  clearIncidentApi,
  createIncidentApi,
  DEFAULT_ORG_SETTINGS,
  deleteIncidentApi,
  deleteScenarioApi,
  dispatchIncidentApi,
  fetchBootstrap,
  loginOperator,
  loginWithGoogleApi,
  logoutOperator,
  registerOperator,
  saveScenarioApi,
  sendSimulatedSensorTelemetry,
  updateOrgSettingsApi,
  updateShelterApi,
  type AuthUser,
  type NewIncidentInput,
  type OrgSettings,
  type SensorReading,
} from './services/agosApi';
import { ErrorBoundary } from './components/ErrorBoundary';
import { DashboardHubView } from './components/DashboardHubView';
import { DigitalTwinView } from './components/DigitalTwinView';
import { EvacuationRouterView } from './components/EvacuationRouterView';
import { FieldOperationsView } from './components/FieldOperationsView';
import { AnalyticsReportView } from './components/AnalyticsReportView';
import { SystemGovernanceView } from './components/SystemGovernanceView';
import { AuthModal } from './components/AuthModal';
import { LandingExperience } from './components/LandingExperience';
import { getPagasaAlert, UI_COPY, type AgosLang } from './utils/agosI18n';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type ActiveTab = 'dashboard' | 'twin' | 'evacuation' | 'operations' | 'analytics' | 'system';

const STORAGE_KEYS = {
  incidents: 'agos_local_incidents_v1',
  scenarios: 'agos_local_scenarios_v1',
  shelters: 'agos_local_shelters_v1',
  settings: 'agos_local_settings_v1',
};

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'twin', label: 'Digital Twin', icon: Activity },
  { id: 'evacuation', label: 'Evacuation', icon: Route },
  { id: 'operations', label: 'Operations', icon: Wrench },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'system', label: 'System', icon: Shield },
];

function shouldSkipLanding(): boolean {
  if (typeof window !== 'undefined') {
    const search = new URLSearchParams(window.location.search);
    if (search.get('autostart') === '1') return true;
  }
  return false;
}

function getInitialTab(): ActiveTab {
  if (typeof window !== 'undefined') {
    const search = new URLSearchParams(window.location.search);
    if (search.get('autostart') === '1') return 'twin';
  }
  return 'dashboard';
}

function AgosWorkspace() {
  const [showLanding, setShowLanding] = useState<boolean>(() => !shouldSkipLanding());
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [lang, setLang] = useState<AgosLang>(() =>
    readLocal<AgosLang>('agos_lang_v1', 'en')
  );
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const presetMenuRef = useRef<HTMLDivElement | null>(null);

  const [basinLocation, setBasinLocation] = useState<GeoLocationAnchor>(DEFAULT_BASIN_LOCATION);
  const [twinVisualMode, setTwinVisualMode] = useState<StylizedTwinMode>('isometric');

  const [user, setUser] = useState<AuthUser | null>(null);
  const [backendConnected, setBackendConnected] = useState(false);
  const [demoMode, setDemoMode] = useState(true);
  const [googleClientId, setGoogleClientId] = useState<string>(
    () => (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || ''
  );
  const [pendingEntry, setPendingEntry] = useState<'dashboard' | 'drill' | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [orgSettings, setOrgSettings] = useState<OrgSettings>(() =>
    readLocal(STORAGE_KEYS.settings, DEFAULT_ORG_SETTINGS)
  );
  const [sensors, setSensors] = useState<SensorReading[]>([]);

  const [baseParams, setBaseParams] = useState<SimulationParams>(DEFAULT_SIMULATION_PARAMS);
  const [stormHour, setStormHour] = useState<number | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string>('N9');
  const [evacOriginNodeId, setEvacOriginNodeId] = useState<string>('N9');
  const [targetShelterId, setTargetShelterId] = useState<string | 'auto'>('auto');
  const [prefillIncidentNode, setPrefillIncidentNode] = useState<string | null>(null);

  const [incidents, setIncidents] = useState<FieldIncident[]>(() =>
    readLocal(STORAGE_KEYS.incidents, SEED_INCIDENTS)
  );
  const [scenarios, setScenarios] = useState<SavedScenario[]>(() =>
    readLocal(STORAGE_KEYS.scenarios, SEED_SCENARIOS)
  );
  const [shelters, setShelters] = useState<EvacuationShelter[]>(() =>
    readLocal(STORAGE_KEYS.shelters, INITIAL_SHELTERS)
  );

  // Bootstrap from Node.js + SQLite backend (gracefully falls back to LocalStorage if static)
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        const data = await fetchBootstrap();
        if (cancelled) return;
        setBackendConnected(true);
        setDemoMode(Boolean(data.demoMode));
        if (data.googleClientId) {
          setGoogleClientId(data.googleClientId);
        }
        setUser(data.user);
        setOrgSettings(data.settings);
        setIncidents(data.incidents);
        setScenarios(data.scenarios);
        setShelters(data.shelters);
        setSensors(data.sensors);
      } catch {
        if (!cancelled) {
          setBackendConnected(false);
        }
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Subscribe to live Server-Sent Events when backend is online
  useEffect(() => {
    if (!backendConnected || typeof EventSource === 'undefined') return;
    const es = new EventSource('/api/stream');
    es.addEventListener('sensor_update', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as { reading?: SensorReading };
        if (parsed.reading) {
          setSensors((prev) => [parsed.reading!, ...prev.filter((s) => s.id !== parsed.reading!.id)].slice(0, 20));
        }
      } catch {
        // ignore malformed event
      }
    });
    es.addEventListener('workspace_update', (evt) => {
      try {
        const parsed = JSON.parse((evt as MessageEvent).data) as {
          type?: string;
          id?: string;
          settings?: OrgSettings;
          incident?: FieldIncident;
          shelter?: EvacuationShelter;
        };
        if (parsed.type === 'settings_updated' && parsed.settings) {
          setOrgSettings(parsed.settings);
        } else if (parsed.type === 'incident_created' && parsed.incident) {
          setIncidents((prev) => [
            parsed.incident!,
            ...prev.filter((i) => i.id !== parsed.incident!.id),
          ]);
        } else if (parsed.type === 'incident_updated' && parsed.incident) {
          setIncidents((prev) =>
            prev.map((i) => (i.id === parsed.incident!.id ? parsed.incident! : i))
          );
        } else if (parsed.type === 'incident_deleted' && parsed.id) {
          setIncidents((prev) => prev.filter((i) => i.id !== parsed.id));
        } else if (parsed.type === 'shelter_updated' && parsed.shelter) {
          setShelters((prev) =>
            prev.map((s) => (s.id === parsed.shelter!.id ? parsed.shelter! : s))
          );
        }
      } catch {
        // ignore
      }
    });
    return () => {
      es.close();
    };
  }, [backendConnected]);

  // Keep browser document title aligned with white-label branding
  useEffect(() => {
    document.title = `${orgSettings.systemTitle} — ${orgSettings.systemSubtitle}`;
  }, [orgSettings.systemTitle, orgSettings.systemSubtitle]);

  // Persist language choice & capture PWA install prompt
  useEffect(() => {
    writeLocal('agos_lang_v1', lang);
  }, [lang]);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    return () => window.removeEventListener('beforeinstallprompt', onBeforeInstall);
  }, []);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    setInstallPrompt(null);
  };

  const handleToggleLang = () => setLang((prev) => (prev === 'en' ? 'fil' : 'en'));
  const t = UI_COPY[lang];

  // Persist local fallback state when offline
  useEffect(() => {
    if (!backendConnected) writeLocal(STORAGE_KEYS.incidents, incidents);
  }, [backendConnected, incidents]);

  useEffect(() => {
    if (!backendConnected) writeLocal(STORAGE_KEYS.scenarios, scenarios);
  }, [backendConnected, scenarios]);

  useEffect(() => {
    if (!backendConnected) writeLocal(STORAGE_KEYS.shelters, shelters);
  }, [backendConnected, shelters]);

  useEffect(() => {
    if (!backendConnected) writeLocal(STORAGE_KEYS.settings, orgSettings);
  }, [backendConnected, orgSettings]);

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (presetMenuRef.current && !presetMenuRef.current.contains(event.target as Node)) {
        setPresetMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const activeParams = useMemo(
    () => (stormHour === null ? baseParams : computeStormParamsAtHour(baseParams, stormHour)),
    [baseParams, stormHour]
  );

  const simulation = useMemo(
    () => runCatchmentSimulation(activeParams, incidents),
    [activeParams, incidents]
  );

  const activePreset = useMemo(
    () =>
      STORM_PRESETS.find(
        (p) => p.rainfallMmHr === baseParams.rainfallMmHr && p.tideMeters === baseParams.tideMeters
      ) ?? null,
    [baseParams]
  );

  const activeIncidentCount = useMemo(
    () => incidents.filter((i) => i.status !== 'cleared').length,
    [incidents]
  );

  const handleSelectPreset = (presetId: string) => {
    const preset = STORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setStormHour(null);
    setBaseParams((prev) => ({
      ...prev,
      rainfallMmHr: preset.rainfallMmHr,
      tideMeters: preset.tideMeters,
      siltationPct: preset.siltationPct,
    }));
    setPresetMenuOpen(false);
  };

  const completeAuthEntry = (nextUser: AuthUser) => {
    setUser(nextUser);
    setSyncNotice(null);
    if (pendingEntry === 'drill') {
      setPendingEntry(null);
      handleRunCrisisDrill();
      return;
    }
    setPendingEntry(null);
    setShowLanding(false);
  };

  const handleLogin = async (email: string, password: string): Promise<AuthUser> => {
    if (backendConnected) {
      const nextUser = await loginOperator(email, password);
      completeAuthEntry(nextUser);
      return nextUser;
    }
    const role =
      email.includes('admin') ? 'admin' : email.includes('crew') ? 'field_crew' : 'operator';
    const localUser: AuthUser = {
      id: `LOCAL-${role.toUpperCase()}`,
      email,
      displayName:
        role === 'admin'
          ? 'DRRMO Chief Admin'
          : role === 'field_crew'
            ? 'Team Alpha Field Lead'
            : 'Engr. Maya Santos',
      role,
      organization: orgSettings.organizationName,
    };
    completeAuthEntry(localUser);
    return localUser;
  };

  const handleRegister = async (
    displayName: string,
    email: string,
    password: string
  ): Promise<AuthUser> => {
    if (backendConnected) {
      const nextUser = await registerOperator(displayName, email, password);
      completeAuthEntry(nextUser);
      return nextUser;
    }
    const localUser: AuthUser = {
      id: `LOCAL-${Date.now().toString(36).toUpperCase()}`,
      email,
      displayName,
      role: 'operator',
      organization: orgSettings.organizationName,
    };
    completeAuthEntry(localUser);
    return localUser;
  };

  const handleGoogleLogin = async (credential: string): Promise<AuthUser> => {
    if (backendConnected) {
      const nextUser = await loginWithGoogleApi(credential);
      completeAuthEntry(nextUser);
      return nextUser;
    }
    // Static / Vercel mode fallback: decode verified Google GIS JWT payload
    const parts = credential.split('.');
    if (parts.length < 2) {
      throw new Error('Invalid Google credential token.');
    }
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const json = JSON.parse(decodeURIComponent(escape(window.atob(base64)))) as {
      sub?: string;
      email?: string;
      name?: string;
    };
    const email = (json.email || 'google-user@agos.local').toLowerCase();
    const localGoogleUser: AuthUser = {
      id: `GOOGLE-${(json.sub || Date.now().toString()).slice(0, 12)}`,
      email,
      displayName: json.name || email.split('@')[0] || 'Google Operator',
      role: 'operator',
      organization: orgSettings.organizationName,
    };
    completeAuthEntry(localGoogleUser);
    return localGoogleUser;
  };

  const handleAuthButtonClick = async () => {
    if (!user) {
      setAuthModalOpen(true);
      return;
    }
    setAuthBusy(true);
    try {
      if (backendConnected) {
        await logoutOperator();
      }
      setUser(null);
      setShowLanding(true);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleApiGuard = (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) {
      setSyncNotice('Please sign in with an operator account to save changes to the SQLite database.');
      setAuthModalOpen(true);
      return;
    }
    setSyncNotice(err instanceof Error ? err.message : 'Unable to complete action.');
  };

  const handleRunCrisisDrill = () => {
    setBaseParams({
      rainfallMmHr: 95,
      tideMeters: 1.8,
      siltationPct: 24,
      pumpsEnabled: { N4: true, N8: true, N12: true },
      gatesClosed: { N5: true, N10: true },
    });
    setStormHour(null);
    setSelectedNodeId('N9');
    setEvacOriginNodeId('N9');
    setMobileNavOpen(false);
    setShowLanding(false);
    setActiveTab('twin');
  };

  const handleActivateAllMitigation = () => {
    setBaseParams((prev) => ({
      ...prev,
      pumpsEnabled: { N4: true, N8: true, N12: true },
      gatesClosed: { N5: true, N10: true },
    }));
  };

  const handleExportBasinCsv = () => {
    const header = [
      'Code',
      'Station Name',
      'District',
      'Elevation (m)',
      'Total Load (m3/s)',
      'Manning Capacity (m3/s)',
      'Water Depth (m)',
      'Risk Status',
    ];
    const rows = CATCHMENT_NODES.map((n) => {
      const t = simulation.nodes[n.id];
      return [
        n.code,
        `"${n.name}"`,
        `"${n.district}"`,
        n.elevationM.toFixed(1),
        t.totalLoadCms.toFixed(2),
        t.effectiveCapacityCms.toFixed(2),
        t.waterDepthM.toFixed(2),
        t.riskLevel,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agos-basin-telemetry-${activeParams.rainfallMmHr}mmhr.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintSitRep = () => {
    setActiveTab('analytics');
    setMobileNavOpen(false);
    window.setTimeout(() => window.print(), 250);
  };

  const handleCreateIncident = async (input: NewIncidentInput) => {
    if (backendConnected) {
      try {
        const created = await createIncidentApi(input);
        setIncidents((prev) => [created, ...prev]);
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    const nowIso = new Date().toISOString();
    const localItem: FieldIncident = {
      id: `INC-${Date.now().toString(36).toUpperCase()}`,
      ownerId: user?.id || 'local',
      title: input.title,
      nodeId: input.nodeId,
      category: input.category,
      severity: input.severity,
      status: 'reported',
      clogImpactPct: Math.max(0, Math.min(80, Math.round(input.clogImpactPct))),
      assignedCrew: input.assignedCrew || 'Unassigned',
      notes: input.notes,
      createdAtIso: nowIso,
      updatedAtIso: nowIso,
    };
    setIncidents((prev) => [localItem, ...prev]);
  };

  const handleDispatchIncident = async (id: string, assignedCrew: string, notes: string) => {
    if (backendConnected) {
      try {
        const updated = await dispatchIncidentApi(id, assignedCrew, notes);
        setIncidents((prev) => prev.map((item) => (item.id === id ? updated : item)));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    setIncidents((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: 'dispatched', assignedCrew, notes, updatedAtIso: new Date().toISOString() }
          : item
      )
    );
  };

  const handleClearIncident = async (id: string, notes: string) => {
    if (backendConnected) {
      try {
        const updated = await clearIncidentApi(id, notes);
        setIncidents((prev) => prev.map((item) => (item.id === id ? updated : item)));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    setIncidents((prev) =>
      prev.map((item) =>
        item.id === id
          ? { ...item, status: 'cleared', notes, updatedAtIso: new Date().toISOString() }
          : item
      )
    );
  };

  const handleDeleteIncident = async (id: string) => {
    if (backendConnected) {
      try {
        await deleteIncidentApi(id);
        setIncidents((prev) => prev.filter((item) => item.id !== id));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    setIncidents((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSaveScenario = async (name: string) => {
    const payload = {
      name,
      rainfallMmHr: activeParams.rainfallMmHr,
      tideMeters: activeParams.tideMeters,
      siltationPct: activeParams.siltationPct,
      activePumpCount: simulation.summary.activePumpCount,
      peakDischargeCms: simulation.summary.peakDischargeCms,
      floodedNodeCount: simulation.summary.floodedNodeCount,
    };
    if (backendConnected) {
      try {
        const saved = await saveScenarioApi(payload);
        setScenarios((prev) => [saved, ...prev]);
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    const localScenario: SavedScenario = {
      ...payload,
      id: `SC-${Date.now().toString(36).toUpperCase()}`,
      ownerId: user?.id || 'local',
      createdAtIso: new Date().toISOString(),
    };
    setScenarios((prev) => [localScenario, ...prev]);
  };

  const handleDeleteScenario = async (scenarioId: string) => {
    if (backendConnected) {
      try {
        await deleteScenarioApi(scenarioId);
        setScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    setScenarios((prev) => prev.filter((s) => s.id !== scenarioId));
  };

  const handleLoadScenario = (scenario: SavedScenario) => {
    setStormHour(null);
    setBaseParams((prev) => ({
      ...prev,
      rainfallMmHr: scenario.rainfallMmHr,
      tideMeters: scenario.tideMeters,
      siltationPct: scenario.siltationPct,
      pumpsEnabled: {
        N4: scenario.activePumpCount >= 1,
        N8: scenario.activePumpCount >= 2,
        N12: scenario.activePumpCount >= 3,
      },
    }));
    setActiveTab('twin');
  };

  const handleUpdateShelter = async (
    shelterId: string,
    occupiedBeds: number,
    status: EvacuationShelter['status']
  ) => {
    if (backendConnected) {
      try {
        const updated = await updateShelterApi(shelterId, occupiedBeds, status);
        setShelters((prev) => prev.map((s) => (s.id === shelterId ? updated : s)));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    setShelters((prev) =>
      prev.map((s) => (s.id === shelterId ? { ...s, occupiedBeds, status } : s))
    );
  };

  const handleSaveOrgSettings = async (patch: Partial<OrgSettings>) => {
    if (backendConnected) {
      const updated = await updateOrgSettingsApi(patch);
      setOrgSettings(updated);
      return;
    }
    setOrgSettings((prev) => ({
      ...prev,
      ...patch,
      updatedAtIso: new Date().toISOString(),
    }));
  };

  const handleSimulateSensorSurge = async () => {
    const payload = {
      deviceId: 'ESP32-AGOS-N9',
      nodeId: 'N9',
      rainfallMmHr: 108,
      waterDepthM: 0.92,
      tideMeters: 1.95,
      batteryPct: 89,
      signalRssi: -64,
    };
    if (backendConnected) {
      try {
        const reading = await sendSimulatedSensorTelemetry(payload);
        setSensors((prev) => [reading, ...prev.filter((s) => s.id !== reading.id)].slice(0, 20));
        return;
      } catch (err) {
        handleApiGuard(err);
        return;
      }
    }
    const localReading: SensorReading = {
      ...payload,
      id: `TEL-${Date.now().toString(36).toUpperCase()}`,
      status: 'critical',
      recordedAtIso: new Date().toISOString(),
    };
    setSensors((prev) => [localReading, ...prev].slice(0, 20));
  };

  const handleApplySensorToTwin = (reading: SensorReading) => {
    setStormHour(null);
    setBaseParams((prev) => ({
      ...prev,
      rainfallMmHr: Math.round(reading.rainfallMmHr),
      tideMeters: Number(reading.tideMeters.toFixed(1)),
    }));
    setSelectedNodeId(reading.nodeId);
    setActiveTab('twin');
  };

  const operatorFirstName = user?.displayName?.split(' ')[0] || 'Commander';
  const operatorFullName = user?.displayName || t.guestViewer;
  const operatorSubtitle = user
    ? `${user.role.replace('_', ' ')} · ${t.signOutHint}`
    : t.signInHint;
  const pagasa = getPagasaAlert(activeParams.rainfallMmHr, simulation.summary.maxDepthM, lang);
  const operatorInitials = operatorFullName
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full px-3.5 py-3 select-none overflow-hidden">
      {/* Brand Mark (White-Label Ready) */}
      <div className="flex items-center justify-between px-1.5 mb-3.5">
        <button
          type="button"
          onClick={() => {
            setActiveTab('dashboard');
            setMobileNavOpen(false);
          }}
          className="inline-flex items-center gap-2.5 text-left cursor-pointer group min-w-0"
        >
          <span className="w-6 h-6 rounded-md bg-white text-zinc-950 inline-flex items-center justify-center shrink-0">
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" aria-hidden="true">
              <path
                d="M2.5 11.5L6.2 4.5L9.5 10L11.5 6.8L13.5 11.5H2.5Z"
                fill="currentColor"
              />
            </svg>
          </span>
          <div className="min-w-0">
            <div className="font-display text-sm font-semibold tracking-tight text-white truncate">
              {orgSettings.systemTitle}
            </div>
            <div className="text-[10px] text-zinc-500 truncate">
              {orgSettings.organizationName}
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation menu"
          className="lg:hidden p-1 text-zinc-400 hover:text-white cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Basin & Storm Scenario Switcher */}
      <div className="relative mb-4" ref={presetMenuRef}>
        <button
          type="button"
          onClick={() => setPresetMenuOpen((v) => !v)}
          aria-expanded={presetMenuOpen}
          aria-label="Switch active hydrological storm scenario"
          className="w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-xl bg-[#141417] border border-white/[0.08] hover:border-white/[0.16] transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                simulation.summary.maxDepthM >= 0.6
                  ? 'bg-rose-400'
                  : simulation.summary.maxDepthM >= 0.25
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
              }`}
              aria-hidden="true"
            />
            <div className="text-left min-w-0">
              <div className="text-xs font-medium text-zinc-100 truncate">
                {activePreset ? activePreset.name : 'Custom Basin Run'}
              </div>
              <div className="text-[10px] font-mono text-zinc-500 truncate tabular-nums">
                {activeParams.rainfallMmHr} mm/hr · {activeParams.tideMeters.toFixed(1)}m
              </div>
            </div>
          </div>
          <ChevronsUpDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
        </button>

        {presetMenuOpen && (
          <div className="absolute left-0 right-0 mt-1.5 z-40 rounded-xl bg-[#141417] border border-white/[0.1] p-1.5 shadow-2xl">
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-zinc-500">
              Hydrological Presets
            </div>
            {STORM_PRESETS.map((preset) => {
              const selected = activePreset?.id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#222226] text-white font-medium'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="truncate">{preset.name}</span>
                  <span className="text-[10px] font-mono text-zinc-500 tabular-nums shrink-0">
                    {preset.rainfallMmHr}mm
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Platform Navigation */}
      <div className="px-2 mb-2 text-[11px] font-medium text-zinc-500">{t.operationsGroup}</div>
      <nav aria-label="Primary workspace navigation" className="space-y-0.5">
        {NAV_ITEMS.slice(0, 4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1C1C1F] text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-zinc-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t.nav[item.id]}</span>
              </span>
              {item.id === 'operations' && activeIncidentCount > 0 && (
                <span
                  aria-hidden="true"
                  className="text-[10px] font-mono text-zinc-400 tabular-nums"
                >
                  {activeIncidentCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="px-2 mt-3.5 mb-1.5 text-[11px] font-medium text-zinc-500">{t.managementGroup}</div>
      <nav aria-label="Management navigation" className="space-y-0.5">
        {NAV_ITEMS.slice(4).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1C1C1F] text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 truncate">
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-zinc-500'}`}
                  aria-hidden="true"
                />
                <span className="truncate">{t.nav[item.id]}</span>
              </span>
              {item.id === 'system' && sensors[0]?.status === 'critical' && (
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full bg-rose-500"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Quiet Hairline Live Readout + PAGASA Status */}
      <div className="mt-4 pt-3.5 border-t border-white/[0.06] px-2 space-y-2 text-[11px] font-mono tabular-nums">
        <div
          title={pagasa.action}
          className={`flex items-center justify-between px-2 py-1 rounded-md border text-[10px] ${pagasa.badgeClass}`}
        >
          <span className="inline-flex items-center gap-1.5 font-semibold">
            <span className={`w-1.5 h-1.5 rounded-full ${pagasa.dotClass}`} />
            {pagasa.code}
          </span>
          <span className="opacity-80">{activeParams.rainfallMmHr}mm</span>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.peak}</span>
            <span
              className={
                simulation.summary.maxDepthM >= 0.6
                  ? 'text-rose-400'
                  : simulation.summary.maxDepthM >= 0.25
                    ? 'text-amber-300'
                    : 'text-zinc-200'
              }
            >
              {simulation.summary.maxDepthM.toFixed(2)} m
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.flooded}</span>
            <span className="text-zinc-300">{simulation.summary.floodedNodeCount} / 14</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-zinc-500">{t.pumps}</span>
            <span className="text-zinc-300">{simulation.summary.activePumpCount} / 3</span>
          </div>
        </div>
      </div>

      {/* Bottom Stack: Compact Action Bar + Language + Role Auth */}
      <div className="mt-auto pt-3 space-y-2.5">
        <div className="grid grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => {
              setShowLanding(true);
              setMobileNavOpen(false);
            }}
            title={t.home}
            className="flex items-center justify-center py-1.5 rounded-lg text-[11px] text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleExportBasinCsv}
            title={t.csv}
            className="flex items-center justify-center py-1.5 rounded-lg text-[11px] text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handlePrintSitRep}
            title={t.print}
            className="flex items-center justify-center py-1.5 rounded-lg text-[11px] text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={handleToggleLang}
            title="Switch language (EN / FIL)"
            className="flex items-center justify-center py-1.5 rounded-lg text-[10px] font-mono text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            {lang.toUpperCase()}
          </button>
        </div>

        {/* Operator Profile / Role Auth Trigger */}
        <div className="pt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={handleAuthButtonClick}
            disabled={authBusy}
            aria-label={user ? 'Sign out of operator session' : 'Sign in to command center'}
            className="w-full flex items-center justify-between gap-2.5 px-2 py-1.5 rounded-lg hover:bg-white/[0.05] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-full bg-[#242428] border border-white/[0.1] text-zinc-100 text-[11px] font-semibold inline-flex items-center justify-center shrink-0">
                {operatorInitials}
              </span>
              <div className="text-left min-w-0">
                <div className="text-xs font-medium text-zinc-100 truncate">
                  {operatorFullName}
                </div>
                <div className="text-[10px] text-zinc-500 truncate capitalize">
                  {operatorSubtitle}
                </div>
              </div>
            </div>
            {user ? (
              <LogOut className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
            ) : (
              <LogIn className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
    </div>
  );

  if (showLanding || !user) {
    return (
      <>
        <LandingExperience
          orgSettings={orgSettings}
          basinLocation={basinLocation}
          params={activeParams}
          simulation={simulation}
          shelters={shelters}
          activeIncidentCount={activeIncidentCount}
          backendConnected={backendConnected}
          user={user}
          lang={lang}
          onToggleLang={handleToggleLang}
          canInstallPwa={Boolean(installPrompt)}
          onInstallPwa={() => void handleInstallPwa()}
          onEnterWorkspace={(tab) => {
            if (!user) {
              setPendingEntry('dashboard');
              setAuthModalOpen(true);
              return;
            }
            if (tab) setActiveTab(tab);
            setShowLanding(false);
          }}
          onLaunchCrisisDemo={() => {
            if (!user) {
              setPendingEntry('drill');
              setAuthModalOpen(true);
              return;
            }
            handleRunCrisisDrill();
          }}
          onOpenAuth={() => {
            setPendingEntry('dashboard');
            setAuthModalOpen(true);
          }}
        />
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          onLogin={handleLogin}
          onRegister={handleRegister}
          onGoogleLogin={handleGoogleLogin}
          backendConnected={backendConnected}
          demoMode={demoMode}
          googleClientId={googleClientId}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#0E0E10] text-zinc-100 flex flex-col lg:flex-row">
      {/* Print-Only White-Label Executive Report Header */}
      <div className="hidden print:block p-6 border-b border-zinc-300 text-black bg-white">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wider font-semibold">
              {orgSettings.organizationName}
            </div>
            <h1 className="text-xl font-bold">
              {orgSettings.systemTitle} — Hydrological Situation Report (SitRep)
            </h1>
            <div className="text-xs text-zinc-600">
              Basin: {basinLocation.label} · Hotline: {orgSettings.emergencyHotline} · Contact: {orgSettings.contactEmail}
            </div>
          </div>
          <div className="text-right text-xs font-mono">
            <div>Generated: {new Date().toLocaleString()}</div>
            <div>Rainfall: {activeParams.rainfallMmHr} mm/hr · Tide: {activeParams.tideMeters.toFixed(1)} m</div>
          </div>
        </div>
      </div>

      {/* Mobile Header Bar (< lg) */}
      <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-[#0E0E10]/95 backdrop-blur border-b border-white/[0.06] flex items-center justify-between no-print">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="inline-flex items-center gap-2 cursor-pointer"
        >
          <span className="w-6 h-6 rounded-md bg-white text-zinc-950 inline-flex items-center justify-center">
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" aria-hidden="true">
              <path d="M2.5 11.5L6.2 4.5L9.5 10L11.5 6.8L13.5 11.5H2.5Z" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-sm font-semibold text-white">
            {orgSettings.systemTitle}
          </span>
        </button>

        <div className="flex items-center gap-2">
          <span className="text-xs font-mono text-zinc-400">
            {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
          </span>
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open navigation menu"
            className="p-2 rounded-lg bg-[#18181B] border border-white/[0.08] text-zinc-200 hover:text-white cursor-pointer"
          >
            <Menu className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Mobile Slide-Over Sidebar Drawer */}
      {mobileNavOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex no-print"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 w-[250px] max-w-[82vw] h-full bg-[#0E0E10] border-r border-white/[0.08]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Desktop Fixed Left Sidebar */}
      <aside className="hidden lg:block w-[236px] shrink-0 h-screen bg-[#0E0E10] overflow-hidden no-print">
        {renderSidebarContent()}
      </aside>

      {/* Main Workspace Frame */}
      <div className="flex-1 min-w-0 lg:h-screen lg:p-2.5 lg:pl-0 flex flex-col overflow-hidden">
        <main
          id="top"
          className="flex-1 min-w-0 lg:h-full lg:overflow-hidden lg:flex lg:flex-col agos-workspace-bg lg:rounded-2xl border-t lg:border border-white/[0.07] overflow-x-hidden"
        >
          {syncNotice && (
            <div className="mx-5 mt-5 px-4 py-2.5 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-200 flex items-center justify-between no-print">
              <span>{syncNotice}</span>
              <button
                type="button"
                onClick={() => setSyncNotice(null)}
                className="font-medium underline cursor-pointer ml-4 text-amber-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <div key="tab-dashboard" className="lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <DashboardHubView
                basinLocation={basinLocation}
                params={activeParams}
                simulation={simulation}
                incidents={incidents}
                shelters={shelters}
                operatorName={operatorFirstName}
                onSelectPreset={handleSelectPreset}
                onLaunchTwin={() => setActiveTab('twin')}
                onRunCrisisDrill={handleRunCrisisDrill}
                onJumpToEvacuation={(nodeId) => {
                  setEvacOriginNodeId(nodeId);
                  setActiveTab('evacuation');
                }}
                onNavigateTab={(tab) => setActiveTab(tab)}
              />
            </div>
          )}

          {activeTab === 'twin' && (
            <div key="tab-twin" className="p-4 lg:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <DigitalTwinView
                basinLocation={basinLocation}
                onChangeBasinLocation={setBasinLocation}
                visualMode={twinVisualMode}
                onChangeVisualMode={setTwinVisualMode}
                baseParams={baseParams}
                activeParams={activeParams}
                simulation={simulation}
                selectedNodeId={selectedNodeId}
                shelters={shelters}
                stormHour={stormHour}
                onChangeStormHour={setStormHour}
                onSelectNode={setSelectedNodeId}
                onUpdateParams={setBaseParams}
                onSaveScenario={handleSaveScenario}
                onJumpToEvacuation={(nodeId) => {
                  setEvacOriginNodeId(nodeId);
                  setActiveTab('evacuation');
                }}
                onJumpToLogIncident={(nodeId) => {
                  setPrefillIncidentNode(nodeId);
                  setActiveTab('operations');
                }}
              />
            </div>
          )}

          {activeTab === 'evacuation' && (
            <div key="tab-evacuation" className="p-4 lg:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <EvacuationRouterView
                basinLocation={basinLocation}
                onChangeBasinLocation={setBasinLocation}
                visualMode={twinVisualMode}
                onChangeVisualMode={setTwinVisualMode}
                params={activeParams}
                simulation={simulation}
                shelters={shelters}
                originNodeId={evacOriginNodeId}
                targetShelterId={targetShelterId}
                onChangeOrigin={setEvacOriginNodeId}
                onChangeTargetShelter={setTargetShelterId}
                onActivateAllMitigation={handleActivateAllMitigation}
                onUpdateShelter={handleUpdateShelter}
              />
            </div>
          )}

          {activeTab === 'operations' && (
            <div key="tab-operations" className="p-4 lg:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <FieldOperationsView
                incidents={incidents}
                prefillNodeId={prefillIncidentNode}
                onClearPrefillNode={() => setPrefillIncidentNode(null)}
                onCreateIncident={handleCreateIncident}
                onDispatchIncident={handleDispatchIncident}
                onClearIncident={handleClearIncident}
                onDeleteIncident={handleDeleteIncident}
              />
            </div>
          )}

          {activeTab === 'analytics' && (
            <div key="tab-analytics" className="p-4 lg:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <AnalyticsReportView
                params={baseParams}
                simulation={simulation}
                incidents={incidents}
                scenarios={scenarios}
                onLoadScenario={handleLoadScenario}
                onDeleteScenario={handleDeleteScenario}
              />
            </div>
          )}

          {activeTab === 'system' && (
            <div key="tab-system" className="p-4 lg:p-5 lg:flex-1 lg:min-h-0 lg:overflow-hidden agos-enter">
              <SystemGovernanceView
                user={user}
                backendConnected={backendConnected}
                settings={orgSettings}
                sensors={sensors}
                onSaveSettings={handleSaveOrgSettings}
                onSimulateSensorSurge={handleSimulateSensorSurge}
                onApplySensorToTwin={handleApplySensorToTwin}
                onOpenAuth={() => setAuthModalOpen(true)}
              />
            </div>
          )}
        </main>
      </div>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onLogin={handleLogin}
        onRegister={handleRegister}
        onGoogleLogin={handleGoogleLogin}
        backendConnected={backendConnected}
        demoMode={demoMode}
        googleClientId={googleClientId}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AgosWorkspace />
    </ErrorBoundary>
  );
}
