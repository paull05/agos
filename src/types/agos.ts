export type NodeRole = 'headwater' | 'junction' | 'pump_station' | 'floodgate' | 'outfall';

export type RiskLevel = 'nominal' | 'advisory' | 'critical';

export interface CatchmentNode {
  id: string;
  code: string;
  name: string;
  district: string;
  role: NodeRole;
  x: number; // 0..1000 canvas space
  y: number; // 0..620 canvas space
  elevationM: number; // meters above sea level
  areaHa: number; // sub-basin contributing area in hectares
  runoffCoeff: number; // Rational method C (0.35 - 0.92)
  drainDiameterM: number; // equivalent trunk culvert diameter (m)
  slope: number; // hydraulic gradient (m/m)
  manningN: number; // Manning roughness coefficient
  population: number; // estimated local residents
  pumpCapacityCms?: number; // rated diversion capacity if pump_station
  detentionCapacityCms?: number; // temporary peak shaving if floodgate/weir
}

export interface HydraulicConduit {
  id: string;
  from: string;
  to: string;
  kind: 'river' | 'culvert';
  lengthM: number;
  diameterM: number;
  slope: number;
  manningN: number;
}

export interface RoadCorridor {
  id: string;
  from: string;
  to: string;
  name: string;
  distanceKm: number;
  crownElevationOffsetM: number; // higher offset = elevated road/bridge
}

export interface EvacuationShelter {
  id: string;
  nodeId: string;
  name: string;
  elevationM: number;
  capacity: number;
  occupiedBeds: number;
  status: 'open' | 'full' | 'standby';
  suppliesPct: number;
  hasMedicalPost: boolean;
}

export interface SimulationParams {
  rainfallMmHr: number; // 0..200
  tideMeters: number; // 0..3.5
  siltationPct: number; // 0..70
  pumpsEnabled: Record<string, boolean>; // keyed by nodeId
  gatesClosed: Record<string, boolean>; // keyed by nodeId (closed = active detention)
}

export interface StormPreset {
  id: string;
  name: string;
  subtitle: string;
  rainfallMmHr: number;
  tideMeters: number;
  siltationPct: number;
}

export type IncidentCategory = 'drain_clog' | 'pump_fault' | 'road_inundation' | 'gate_jam';
export type IncidentSeverity = 'advisory' | 'high' | 'critical';
export type IncidentStatus = 'reported' | 'dispatched' | 'cleared';

export interface FieldIncident {
  id: string;
  ownerId: string;
  title: string;
  nodeId: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  status: IncidentStatus;
  clogImpactPct: number; // 0..80
  assignedCrew: string;
  notes: string;
  createdAtIso: string;
  updatedAtIso: string;
}

export interface SavedScenario {
  id: string;
  ownerId: string;
  name: string;
  rainfallMmHr: number;
  tideMeters: number;
  siltationPct: number;
  activePumpCount: number;
  peakDischargeCms: number;
  floodedNodeCount: number;
  createdAtIso: string;
}

export interface NodeTelemetry {
  nodeId: string;
  localRunoffCms: number;
  inflowCms: number;
  totalLoadCms: number;
  effectiveCapacityCms: number;
  pumpDivertedCms: number;
  gateRetainedCms: number;
  outflowCms: number;
  effectiveSiltationPct: number;
  utilizationRatio: number; // totalLoad / capacity
  waterDepthM: number; // street-level inundation depth (m)
  riskLevel: RiskLevel;
  activeClogCount: number;
}

export interface ConduitTelemetry {
  id: string;
  from: string;
  to: string;
  flowCms: number;
  capacityCms: number;
  utilizationRatio: number;
  velocityMs: number;
  riskLevel: RiskLevel;
}

export interface RoadTelemetry {
  id: string;
  from: string;
  to: string;
  name: string;
  distanceKm: number;
  waterDepthM: number;
  passability: 'dry' | 'caution' | 'blocked';
}

export interface SimulationResult {
  nodes: Record<string, NodeTelemetry>;
  conduits: Record<string, ConduitTelemetry>;
  roads: Record<string, RoadTelemetry>;
  summary: {
    peakDischargeCms: number;
    unmitigatedPeakCms: number;
    mitigationReductionPct: number;
    maxDepthM: number;
    floodedNodeCount: number;
    advisoryNodeCount: number;
    blockedRoadCount: number;
    populationAtRisk: number;
    activePumpCount: number;
    totalPumpExtractionCms: number;
  };
}

export interface HydrographPoint {
  hour: number;
  label: string;
  rainfallMmHr: number;
  unmitigatedCms: number;
  mitigatedCms: number;
}

export interface EvacuationRouteOption {
  shelter: EvacuationShelter;
  reachable: boolean;
  pathNodeIds: string[];
  roadIds: string[];
  distanceKm: number;
  walkingEtaMin: number;
  vehicleEtaMin: number;
  maxWaterDepthM: number;
  safetyStatus: 'clear' | 'caution' | 'isolated';
  remainingBeds: number;
}

export interface EvacuationRouteResult {
  originNodeId: string;
  selectedOption: EvacuationRouteOption | null;
  alternatives: EvacuationRouteOption[];
}
