import { CATCHMENT_NODES, ROAD_CORRIDORS } from './catchmentData';
import type {
  EvacuationRouteOption,
  EvacuationRouteResult,
  EvacuationShelter,
  SimulationResult,
} from '../types/agos';

interface GraphEdge {
  to: string;
  roadId: string;
  distanceKm: number;
  waterDepthM: number;
  weight: number;
}

function buildFloodAwareGraph(simulation: SimulationResult): Record<string, GraphEdge[]> {
  const graph: Record<string, GraphEdge[]> = {};
  for (const node of CATCHMENT_NODES) {
    graph[node.id] = [];
  }

  for (const road of ROAD_CORRIDORS) {
    const telemetry = simulation.roads[road.id];
    if (!telemetry || telemetry.passability === 'blocked') {
      continue; // Impassable deep flood corridor (>= 0.45m)
    }

    const penaltyMultiplier = telemetry.passability === 'caution' ? 2.8 : 1.0;
    const weight = road.distanceKm * penaltyMultiplier;

    graph[road.from].push({
      to: road.to,
      roadId: road.id,
      distanceKm: road.distanceKm,
      waterDepthM: telemetry.waterDepthM,
      weight,
    });
    graph[road.to].push({
      to: road.from,
      roadId: road.id,
      distanceKm: road.distanceKm,
      waterDepthM: telemetry.waterDepthM,
      weight,
    });
  }

  return graph;
}

function dijkstraPath(
  originNodeId: string,
  targetNodeId: string,
  graph: Record<string, GraphEdge[]>
): {
  reachable: boolean;
  pathNodeIds: string[];
  roadIds: string[];
  distanceKm: number;
  maxWaterDepthM: number;
  weightedCost: number;
} {
  if (originNodeId === targetNodeId) {
    return {
      reachable: true,
      pathNodeIds: [originNodeId],
      roadIds: [],
      distanceKm: 0,
      maxWaterDepthM: 0,
      weightedCost: 0,
    };
  }

  const dist: Record<string, number> = {};
  const prevNode: Record<string, string | null> = {};
  const prevEdge: Record<string, GraphEdge | null> = {};
  const visited = new Set<string>();

  for (const node of CATCHMENT_NODES) {
    dist[node.id] = Number.POSITIVE_INFINITY;
    prevNode[node.id] = null;
    prevEdge[node.id] = null;
  }
  dist[originNodeId] = 0;

  while (visited.size < CATCHMENT_NODES.length) {
    let current: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const node of CATCHMENT_NODES) {
      if (!visited.has(node.id) && dist[node.id] < bestCost) {
        bestCost = dist[node.id];
        current = node.id;
      }
    }
    if (!current || bestCost === Number.POSITIVE_INFINITY) break;
    if (current === targetNodeId) break;
    visited.add(current);

    for (const edge of graph[current] ?? []) {
      if (visited.has(edge.to)) continue;
      const alt = dist[current] + edge.weight;
      if (alt < dist[edge.to]) {
        dist[edge.to] = alt;
        prevNode[edge.to] = current;
        prevEdge[edge.to] = edge;
      }
    }
  }

  if (dist[targetNodeId] === Number.POSITIVE_INFINITY) {
    return {
      reachable: false,
      pathNodeIds: [],
      roadIds: [],
      distanceKm: 0,
      maxWaterDepthM: 0,
      weightedCost: Number.POSITIVE_INFINITY,
    };
  }

  const pathNodeIds: string[] = [];
  const roadIds: string[] = [];
  let distanceKm = 0;
  let maxWaterDepthM = 0;

  let cursor: string | null = targetNodeId;
  while (cursor) {
    pathNodeIds.unshift(cursor);
    const edge = prevEdge[cursor];
    if (edge) {
      roadIds.unshift(edge.roadId);
      distanceKm += edge.distanceKm;
      if (edge.waterDepthM > maxWaterDepthM) maxWaterDepthM = edge.waterDepthM;
    }
    cursor = prevNode[cursor];
  }

  return {
    reachable: true,
    pathNodeIds,
    roadIds,
    distanceKm: Number(distanceKm.toFixed(2)),
    maxWaterDepthM: Number(maxWaterDepthM.toFixed(2)),
    weightedCost: dist[targetNodeId],
  };
}

/**
 * Solves optimal flood-aware evacuation routes from any catchment zone to
 * available evacuation shelters using Dijkstra's algorithm on dry/wadeable road links.
 */
export function computeEvacuationRoute(
  originNodeId: string,
  targetShelterId: string | 'auto',
  simulation: SimulationResult,
  shelters: EvacuationShelter[]
): EvacuationRouteResult {
  const graph = buildFloodAwareGraph(simulation);

  const evaluated: Array<EvacuationRouteOption & { score: number }> = shelters.map((shelter) => {
    const remainingBeds = Math.max(0, shelter.capacity - shelter.occupiedBeds);
    const isAvailable = shelter.status === 'open' && remainingBeds > 0;
    const path = dijkstraPath(originNodeId, shelter.nodeId, graph);

    if (!path.reachable) {
      return {
        shelter,
        reachable: false,
        pathNodeIds: [],
        roadIds: [],
        distanceKm: 0,
        walkingEtaMin: 0,
        vehicleEtaMin: 0,
        maxWaterDepthM: 0,
        safetyStatus: 'isolated',
        remainingBeds,
        score: Number.POSITIVE_INFINITY,
      };
    }

    const walkSpeedKmH = path.maxWaterDepthM >= 0.15 ? 2.6 : 4.2;
    const truckSpeedKmH = path.maxWaterDepthM >= 0.15 ? 14 : 26;
    const walkingEtaMin = Math.max(1, Math.round((path.distanceKm / walkSpeedKmH) * 60));
    const vehicleEtaMin = Math.max(1, Math.round((path.distanceKm / truckSpeedKmH) * 60));
    const safetyStatus: EvacuationRouteOption['safetyStatus'] =
      path.maxWaterDepthM >= 0.15 ? 'caution' : 'clear';

    // Score prioritizes open shelters with beds, then lowest safety-weighted travel cost
    const availabilityPenalty = isAvailable ? 0 : 1000;
    const capacityBonus = Math.min(0.6, remainingBeds / 1000);
    const score = availabilityPenalty + path.weightedCost - capacityBonus;

    return {
      shelter,
      reachable: true,
      pathNodeIds: path.pathNodeIds,
      roadIds: path.roadIds,
      distanceKm: path.distanceKm,
      walkingEtaMin,
      vehicleEtaMin,
      maxWaterDepthM: path.maxWaterDepthM,
      safetyStatus,
      remainingBeds,
      score,
    };
  });

  evaluated.sort((a, b) => a.score - b.score);

  const cleanOptions: EvacuationRouteOption[] = evaluated.map(({ score: _score, ...rest }) => rest);

  let selectedOption: EvacuationRouteOption | null = null;
  if (targetShelterId === 'auto') {
    selectedOption =
      cleanOptions.find((opt) => opt.reachable && opt.shelter.status === 'open' && opt.remainingBeds > 0) ??
      cleanOptions.find((opt) => opt.reachable) ??
      cleanOptions[0] ??
      null;
  } else {
    selectedOption = cleanOptions.find((opt) => opt.shelter.id === targetShelterId) ?? cleanOptions[0] ?? null;
  }

  return {
    originNodeId,
    selectedOption,
    alternatives: cleanOptions,
  };
}
