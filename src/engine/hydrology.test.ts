import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateManningCapacity,
  calculateRationalRunoff,
  computeStormParamsAtHour,
  generateHydrographSeries,
  runCatchmentSimulation,
} from './hydrology';
import { DEFAULT_SIMULATION_PARAMS, SEED_INCIDENTS } from './catchmentData';
import type { SimulationParams } from '../types/agos';

test('Rational Method runoff computes Q = C*i*A/360 accurately', () => {
  // C = 0.8, i = 90 mm/hr, A = 100 ha => (0.8 * 90 * 100) / 360 = 20 m^3/s
  const q = calculateRationalRunoff(0.8, 90, 100);
  assert.equal(Number(q.toFixed(4)), 20);
  assert.equal(calculateRationalRunoff(0.8, 0, 100), 0);
});

test('Manning capacity decreases linearly with siltation percentage', () => {
  const cleanCap = calculateManningCapacity(3.0, 0.008, 0.015, 0);
  const halfCloggedCap = calculateManningCapacity(3.0, 0.008, 0.015, 50);
  assert.ok(cleanCap > 0);
  assert.ok(Math.abs(halfCloggedCap - cleanCap * 0.5) < 0.0001);
});

test('Active pumping stations reduce peak discharge compared to unmitigated baseline', () => {
  const stormParams: SimulationParams = {
    rainfallMmHr: 95,
    tideMeters: 1.8,
    siltationPct: 20,
    pumpsEnabled: { N4: true, N8: true, N12: true },
    gatesClosed: { N5: true, N10: true },
  };
  const result = runCatchmentSimulation(stormParams, []);
  assert.ok(result.summary.peakDischargeCms < result.summary.unmitigatedPeakCms);
  assert.ok(result.summary.mitigationReductionPct > 10);
  assert.equal(result.summary.activePumpCount, 3);
});

test('Unresolved drain clog incident increases local siltation and reduces capacity at target node', () => {
  const baseline = runCatchmentSimulation(DEFAULT_SIMULATION_PARAMS, []);
  const withClogs = runCatchmentSimulation(DEFAULT_SIMULATION_PARAMS, SEED_INCIDENTS);

  // N9 has an active 32% clog in SEED_INCIDENTS
  assert.ok(
    withClogs.nodes['N9'].effectiveSiltationPct > baseline.nodes['N9'].effectiveSiltationPct
  );
  assert.ok(
    withClogs.nodes['N9'].effectiveCapacityCms < baseline.nodes['N9'].effectiveCapacityCms
  );
  // N4 incident is cleared so it should NOT add clog impact
  assert.equal(withClogs.nodes['N4'].activeClogCount, 0);
});

test('Higher rainfall intensity increases peak discharge and max depth monotonically', () => {
  const dry = runCatchmentSimulation(
    { ...DEFAULT_SIMULATION_PARAMS, rainfallMmHr: 12, tideMeters: 0.4 },
    []
  );
  const typhoon = runCatchmentSimulation(
    { ...DEFAULT_SIMULATION_PARAMS, rainfallMmHr: 125, tideMeters: 2.1 },
    []
  );
  assert.ok(typhoon.summary.peakDischargeCms > dry.summary.peakDischargeCms * 4);
  assert.ok(typhoon.summary.maxDepthM > dry.summary.maxDepthM);
});

test('24-hour hydrograph returns 24 hourly points with mitigated <= unmitigated discharge', () => {
  const series = generateHydrographSeries(DEFAULT_SIMULATION_PARAMS, SEED_INCIDENTS);
  assert.equal(series.length, 24);
  for (const pt of series) {
    assert.ok(pt.mitigatedCms <= pt.unmitigatedCms + 0.1);
  }
});

test('computeStormParamsAtHour peaks at hour 10 and tapers at start and end hours', () => {
  const start = computeStormParamsAtHour(DEFAULT_SIMULATION_PARAMS, 0);
  const peak = computeStormParamsAtHour(DEFAULT_SIMULATION_PARAMS, 10);
  const tail = computeStormParamsAtHour(DEFAULT_SIMULATION_PARAMS, 23);
  assert.equal(peak.rainfallMmHr, DEFAULT_SIMULATION_PARAMS.rainfallMmHr);
  assert.ok(start.rainfallMmHr < peak.rainfallMmHr * 0.15);
  assert.ok(tail.rainfallMmHr < peak.rainfallMmHr * 0.15);
});
