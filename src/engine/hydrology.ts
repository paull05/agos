import {
  CATCHMENT_NODES,
  HYDRAULIC_CONDUITS,
  ROAD_CORRIDORS,
} from './catchmentData';
import type {
  ConduitTelemetry,
  FieldIncident,
  HydrographPoint,
  NodeTelemetry,
  RiskLevel,
  RoadTelemetry,
  SimulationParams,
  SimulationResult,
} from '../types/agos';

/**
 * Rational Method peak surface runoff in m^3/s:
 * Q = (C * i * A) / 360
 * where C = dimensionless runoff coefficient, i = rainfall intensity (mm/hr), A = area (hectares).
 */
export function calculateRationalRunoff(
  runoffCoeff: number,
  rainfallMmHr: number,
  areaHa: number
): number {
  if (rainfallMmHr <= 0 || areaHa <= 0 || runoffCoeff <= 0) return 0;
  return (runoffCoeff * rainfallMmHr * areaHa) / 360;
}

/**
 * Manning's Equation for full circular/box-equivalent trunk culvert flow capacity (m^3/s),
 * derated by effective siltation/clogging percentage (0..85%).
 * Q_cap = (1 / n) * A * R_h^(2/3) * S^(1/2)
 * For a full pipe of diameter D: A = pi * D^2 / 4, R_h = D / 4.
 * Multiplied by a parallel urban street-gutter & channel conveyance factor (2.4x)
 * to model combined trunk + surface channel conveyance.
 */
export function calculateManningCapacity(
  diameterM: number,
  slope: number,
  manningN: number,
  effectiveSiltationPct: number
): number {
  const safeSilt = Math.min(85, Math.max(0, effectiveSiltationPct));
  const area = (Math.PI * diameterM * diameterM) / 4;
  const hydraulicRadius = diameterM / 4;
  const baseCapacity =
    (1 / Math.max(0.008, manningN)) *
    area *
    Math.pow(hydraulicRadius, 2 / 3) *
    Math.sqrt(Math.max(0.0005, slope));
  const urbanConveyanceFactor = 2.4;
  return baseCapacity * urbanConveyanceFactor * (1 - safeSilt / 100);
}

export function classifyRisk(waterDepthM: number, utilizationRatio: number): RiskLevel {
  if (waterDepthM >= 0.45 || utilizationRatio >= 1.15) return 'critical';
  if (waterDepthM >= 0.15 || utilizationRatio >= 0.82) return 'advisory';
  return 'nominal';
}

function getTopologicalNodeOrder(): string[] {
  const inDegree: Record<string, number> = {};
  const adj: Record<string, string[]> = {};
  for (const node of CATCHMENT_NODES) {
    inDegree[node.id] = 0;
    adj[node.id] = [];
  }
  for (const c of HYDRAULIC_CONDUITS) {
    adj[c.from].push(c.to);
    inDegree[c.to] = (inDegree[c.to] ?? 0) + 1;
  }
  const queue: string[] = Object.keys(inDegree).filter((id) => inDegree[id] === 0);
  const order: string[] = [];
  while (queue.length > 0) {
    const current = queue.shift()!;
    order.push(current);
    for (const next of adj[current]) {
      inDegree[next] -= 1;
      if (inDegree[next] === 0) queue.push(next);
    }
  }
  return order;
}

const TOPO_ORDER = getTopologicalNodeOrder();
const NODE_MAP = Object.fromEntries(CATCHMENT_NODES.map((n) => [n.id, n]));
const OUTGOING_CONDUITS: Record<string, typeof HYDRAULIC_CONDUITS> = {};
for (const node of CATCHMENT_NODES) {
  OUTGOING_CONDUITS[node.id] = HYDRAULIC_CONDUITS.filter((c) => c.from === node.id);
}

function computeNetworkPass(
  params: SimulationParams,
  activeIncidents: FieldIncident[],
  ignoreMitigation: boolean
): {
  nodes: Record<string, NodeTelemetry>;
  conduits: Record<string, ConduitTelemetry>;
  peakDischargeCms: number;
  totalPumpExtractionCms: number;
  activePumpCount: number;
} {
  const nodeIncidentsMap: Record<string, FieldIncident[]> = {};
  for (const inc of activeIncidents) {
    if (inc.status === 'cleared') continue;
    if (!nodeIncidentsMap[inc.nodeId]) nodeIncidentsMap[inc.nodeId] = [];
    nodeIncidentsMap[inc.nodeId].push(inc);
  }

  const incomingFlow: Record<string, number> = {};
  for (const n of CATCHMENT_NODES) incomingFlow[n.id] = 0;

  const nodesTelemetry: Record<string, NodeTelemetry> = {};
  const conduitsTelemetry: Record<string, ConduitTelemetry> = {};

  let peakDischargeCms = 0;
  let totalPumpExtractionCms = 0;
  let activePumpCount = 0;

  for (const nodeId of TOPO_ORDER) {
    const node = NODE_MAP[nodeId];
    const activeNodeIncs = nodeIncidentsMap[nodeId] ?? [];
    const incidentClogSum = activeNodeIncs.reduce(
      (acc, item) => (item.category === 'drain_clog' || item.category === 'gate_jam' ? acc + item.clogImpactPct : acc),
      0
    );
    const hasPumpFault = activeNodeIncs.some((item) => item.category === 'pump_fault');

    const effectiveSiltationPct = Math.min(82, params.siltationPct + incidentClogSum);
    const localRunoffCms = calculateRationalRunoff(node.runoffCoeff, params.rainfallMmHr, node.areaHa);
    const inflowCms = incomingFlow[nodeId] ?? 0;

    // Tidal tailwater backwater surcharge affects low-lying estuary nodes (< 14m masl)
    const tidalInfluence = Math.max(0, (14.5 - node.elevationM) / 10);
    const tidalBackwaterFactor = Math.max(0, params.tideMeters - 0.8) * tidalInfluence;

    const rawCapacityCms = calculateManningCapacity(
      node.drainDiameterM,
      node.slope,
      node.manningN,
      effectiveSiltationPct
    );
    // High tide reduces effective outfall hydraulic gradient
    const effectiveCapacityCms = Math.max(
      4,
      rawCapacityCms * Math.max(0.48, 1 - tidalBackwaterFactor * 0.22)
    );

    const totalLoadCms = localRunoffCms + inflowCms;

    // Pumping station diversion (exports water out of trunk via pressurized outfall)
    let pumpDivertedCms = 0;
    if (
      !ignoreMitigation &&
      node.role === 'pump_station' &&
      node.pumpCapacityCms &&
      params.pumpsEnabled[nodeId] &&
      !hasPumpFault
    ) {
      activePumpCount += 1;
      pumpDivertedCms = Math.min(totalLoadCms * 0.72, node.pumpCapacityCms);
      totalPumpExtractionCms += pumpDivertedCms;
    }

    // Floodgate / detention weir peak attenuation
    let gateRetainedCms = 0;
    if (
      !ignoreMitigation &&
      node.role === 'floodgate' &&
      node.detentionCapacityCms &&
      params.gatesClosed[nodeId]
    ) {
      gateRetainedCms = Math.min(
        Math.max(0, totalLoadCms - effectiveCapacityCms * 0.25),
        node.detentionCapacityCms
      );
    }

    const netLoadCms = Math.max(0, totalLoadCms - pumpDivertedCms - gateRetainedCms);
    const utilizationRatio = netLoadCms / effectiveCapacityCms;

    // Street-level inundation depth (meters) when discharge exceeds culvert capacity or tidal backpressure builds
    let waterDepthM = 0;
    if (utilizationRatio > 0.85) {
      const excessCms = Math.max(0, netLoadCms - effectiveCapacityCms * 0.85);
      // Calibrated urban ponding depth function (meters)
      waterDepthM = Math.min(2.4, Math.pow(excessCms / (node.areaHa * 0.14), 0.78) * 0.42);
    }
    if (tidalBackwaterFactor > 0.25 && utilizationRatio > 0.65) {
      waterDepthM = Math.min(2.4, waterDepthM + tidalBackwaterFactor * 0.18);
    }

    const riskLevel = classifyRisk(waterDepthM, utilizationRatio);

    // Outflow routed downstream (capped slightly by temporary ponding storage on severe overflow)
    const pondingRetention = waterDepthM > 0.35 ? netLoadCms * 0.08 : 0;
    const outflowCms = Math.max(0, netLoadCms - pondingRetention);

    if (outflowCms > peakDischargeCms) {
      peakDischargeCms = outflowCms;
    }

    nodesTelemetry[nodeId] = {
      nodeId,
      localRunoffCms: Number(localRunoffCms.toFixed(2)),
      inflowCms: Number(inflowCms.toFixed(2)),
      totalLoadCms: Number(totalLoadCms.toFixed(2)),
      effectiveCapacityCms: Number(effectiveCapacityCms.toFixed(2)),
      pumpDivertedCms: Number(pumpDivertedCms.toFixed(2)),
      gateRetainedCms: Number(gateRetainedCms.toFixed(2)),
      outflowCms: Number(outflowCms.toFixed(2)),
      effectiveSiltationPct: Number(effectiveSiltationPct.toFixed(1)),
      utilizationRatio: Number(utilizationRatio.toFixed(3)),
      waterDepthM: Number(waterDepthM.toFixed(2)),
      riskLevel,
      activeClogCount: activeNodeIncs.length,
    };

    // Distribute outflow across outgoing conduits proportional to their Manning capacities
    const outgoing = OUTGOING_CONDUITS[nodeId] ?? [];
    if (outgoing.length > 0) {
      const conduitCaps = outgoing.map((c) =>
        calculateManningCapacity(c.diameterM, c.slope, c.manningN, effectiveSiltationPct * 0.7)
      );
      const totalOutCap = conduitCaps.reduce((a, b) => a + b, 0) || 1;

      outgoing.forEach((conduit, idx) => {
        const share = conduitCaps[idx] / totalOutCap;
        const flowCms = outflowCms * share;
        const capCms = conduitCaps[idx];
        const util = flowCms / Math.max(1, capCms);
        const crossSection = (Math.PI * conduit.diameterM * conduit.diameterM) / 4;
        const velocityMs = Math.min(5.5, flowCms / Math.max(0.5, crossSection * 1.8));
        incomingFlow[conduit.to] = (incomingFlow[conduit.to] ?? 0) + flowCms;

        conduitsTelemetry[conduit.id] = {
          id: conduit.id,
          from: conduit.from,
          to: conduit.to,
          flowCms: Number(flowCms.toFixed(2)),
          capacityCms: Number(capCms.toFixed(2)),
          utilizationRatio: Number(util.toFixed(3)),
          velocityMs: Number(velocityMs.toFixed(2)),
          riskLevel: util >= 1.1 ? 'critical' : util >= 0.8 ? 'advisory' : 'nominal',
        };
      });
    }
  }

  return {
    nodes: nodesTelemetry,
    conduits: conduitsTelemetry,
    peakDischargeCms: Number(peakDischargeCms.toFixed(1)),
    totalPumpExtractionCms: Number(totalPumpExtractionCms.toFixed(1)),
    activePumpCount,
  };
}

export function runCatchmentSimulation(
  params: SimulationParams,
  activeIncidents: FieldIncident[]
): SimulationResult {
  const mitigated = computeNetworkPass(params, activeIncidents, false);
  const unmitigated = computeNetworkPass(params, activeIncidents, true);

  const roads: Record<string, RoadTelemetry> = {};
  let blockedRoadCount = 0;

  for (const road of ROAD_CORRIDORS) {
    const depthA = mitigated.nodes[road.from]?.waterDepthM ?? 0;
    const depthB = mitigated.nodes[road.to]?.waterDepthM ?? 0;
    const rawRoadDepth = Math.max(depthA, depthB) * 0.72 + Math.min(depthA, depthB) * 0.28;
    const waterDepthM = Number(Math.max(0, rawRoadDepth - road.crownElevationOffsetM).toFixed(2));
    const passability: RoadTelemetry['passability'] =
      waterDepthM >= 0.45 ? 'blocked' : waterDepthM >= 0.15 ? 'caution' : 'dry';
    if (passability === 'blocked') blockedRoadCount += 1;

    roads[road.id] = {
      id: road.id,
      from: road.from,
      to: road.to,
      name: road.name,
      distanceKm: road.distanceKm,
      waterDepthM,
      passability,
    };
  }

  let maxDepthM = 0;
  let floodedNodeCount = 0;
  let advisoryNodeCount = 0;
  let populationAtRisk = 0;

  for (const node of CATCHMENT_NODES) {
    const t = mitigated.nodes[node.id];
    if (t.waterDepthM > maxDepthM) maxDepthM = t.waterDepthM;
    if (t.riskLevel === 'critical') {
      floodedNodeCount += 1;
      populationAtRisk += Math.round(node.population * 0.65);
    } else if (t.riskLevel === 'advisory') {
      advisoryNodeCount += 1;
      populationAtRisk += Math.round(node.population * 0.2);
    }
  }

  const mitigationReductionPct =
    unmitigated.peakDischargeCms > 0
      ? Number(
          Math.max(
            0,
            ((unmitigated.peakDischargeCms - mitigated.peakDischargeCms) / unmitigated.peakDischargeCms) * 100
          ).toFixed(1)
        )
      : 0;

  return {
    nodes: mitigated.nodes,
    conduits: mitigated.conduits,
    roads,
    summary: {
      peakDischargeCms: mitigated.peakDischargeCms,
      unmitigatedPeakCms: unmitigated.peakDischargeCms,
      mitigationReductionPct,
      maxDepthM: Number(maxDepthM.toFixed(2)),
      floodedNodeCount,
      advisoryNodeCount,
      blockedRoadCount,
      populationAtRisk,
      activePumpCount: mitigated.activePumpCount,
      totalPumpExtractionCms: mitigated.totalPumpExtractionCms,
    },
  };
}

/**
 * Generates a 24-hour synthetic SCS-style storm hyetograph & paired
 * unmitigated vs. mitigated peak discharge hydrograph.
 */
export const STORM_PROFILE_WEIGHTS = [
  0.08, 0.1, 0.14, 0.18, 0.24, 0.34,
  0.48, 0.66, 0.85, 0.96, 1.0, 0.92,
  0.78, 0.62, 0.48, 0.36, 0.28, 0.22,
  0.18, 0.15, 0.12, 0.1, 0.08, 0.06,
];

export function computeStormParamsAtHour(
  baseParams: SimulationParams,
  hour: number
): SimulationParams {
  const clampedHour = Math.max(0, Math.min(23, Math.round(hour)));
  const weight = STORM_PROFILE_WEIGHTS[clampedHour] ?? 1.0;
  const hourRainfall = Number((baseParams.rainfallMmHr * weight).toFixed(1));
  const tideFactor = 0.65 + 0.35 * Math.sin(((clampedHour - 5) / 12) * Math.PI);
  const hourTide = Number((baseParams.tideMeters * Math.max(0.3, tideFactor)).toFixed(2));
  return {
    ...baseParams,
    rainfallMmHr: hourRainfall,
    tideMeters: hourTide,
  };
}

export function generateHydrographSeries(
  params: SimulationParams,
  activeIncidents: FieldIncident[]
): HydrographPoint[] {
  return STORM_PROFILE_WEIGHTS.map((_weight, hour) => {
    const hourParams = computeStormParamsAtHour(params, hour);
    const mit = computeNetworkPass(hourParams, activeIncidents, false);
    const unmit = computeNetworkPass(hourParams, activeIncidents, true);
    return {
      hour,
      label: `T+${String(hour).padStart(2, '0')}h`,
      rainfallMmHr: hourParams.rainfallMmHr,
      unmitigatedCms: unmit.peakDischargeCms,
      mitigatedCms: mit.peakDischargeCms,
    };
  });
}
