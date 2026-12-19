import test from 'node:test';
import assert from 'node:assert/strict';
import { computeEvacuationRoute } from './evacuationRouter';
import { runCatchmentSimulation } from './hydrology';
import { DEFAULT_SIMULATION_PARAMS, INITIAL_SHELTERS } from './catchmentData';

test('Dijkstra router finds a clear dry path from lowland N9 to an open shelter under normal flow', () => {
  const sim = runCatchmentSimulation(
    { ...DEFAULT_SIMULATION_PARAMS, rainfallMmHr: 15, tideMeters: 0.5, siltationPct: 10 },
    []
  );
  const result = computeEvacuationRoute('N9', 'auto', sim, INITIAL_SHELTERS);
  assert.ok(result.selectedOption);
  assert.equal(result.selectedOption.reachable, true);
  assert.equal(result.selectedOption.safetyStatus, 'clear');
  assert.equal(result.selectedOption.pathNodeIds[0], 'N9');
  assert.ok(result.selectedOption.distanceKm > 0);
});

test('Auto shelter selection skips shelters marked full and chooses an open alternative', () => {
  const sim = runCatchmentSimulation(
    { ...DEFAULT_SIMULATION_PARAMS, rainfallMmHr: 20, tideMeters: 0.5 },
    []
  );
  const firstRun = computeEvacuationRoute('N7', 'auto', sim, INITIAL_SHELTERS);
  const preferredId = firstRun.selectedOption!.shelter.id;

  const updatedShelters = INITIAL_SHELTERS.map((s) =>
    s.id === preferredId ? { ...s, occupiedBeds: s.capacity, status: 'full' as const } : s
  );
  const rerouted = computeEvacuationRoute('N7', 'auto', sim, updatedShelters);
  assert.ok(rerouted.selectedOption);
  assert.notEqual(rerouted.selectedOption.shelter.id, preferredId);
  assert.equal(rerouted.selectedOption.shelter.status, 'open');
});

test('Router avoids blocked flooded road segments and reports isolated when all exits are impassable', () => {
  const sim = runCatchmentSimulation(
    { ...DEFAULT_SIMULATION_PARAMS, rainfallMmHr: 25, tideMeters: 0.5 },
    []
  );
  // Manually block both road exits from N14 (R24 and R25)
  const modifiedSim = {
    ...sim,
    roads: {
      ...sim.roads,
      R24: { ...sim.roads.R24, waterDepthM: 0.9, passability: 'blocked' as const },
      R25: { ...sim.roads.R25, waterDepthM: 0.85, passability: 'blocked' as const },
    },
  };
  const result = computeEvacuationRoute('N14', 'auto', modifiedSim, INITIAL_SHELTERS);
  assert.ok(result.selectedOption);
  assert.equal(result.selectedOption.reachable, false);
  assert.equal(result.selectedOption.safetyStatus, 'isolated');
});
