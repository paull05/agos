import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_BASIN_LOCATION,
  formatLatLngLabel,
  projectNodeToLatLng,
} from './geoProjection.ts';

test('projectNodeToLatLng maps basin logical center (500, 310) directly to anchor coordinate', () => {
  const res = projectNodeToLatLng({ x: 500, y: 310 }, DEFAULT_BASIN_LOCATION);
  assert.equal(res.lat, DEFAULT_BASIN_LOCATION.lat);
  assert.equal(res.lng, DEFAULT_BASIN_LOCATION.lng);
});

test('projectNodeToLatLng places upland north nodes at higher latitude and eastern nodes at higher longitude', () => {
  const northWest = projectNodeToLatLng({ x: 160, y: 80 }, DEFAULT_BASIN_LOCATION);
  const southEast = projectNodeToLatLng({ x: 860, y: 540 }, DEFAULT_BASIN_LOCATION);
  assert.ok(northWest.lat > DEFAULT_BASIN_LOCATION.lat);
  assert.ok(northWest.lng < DEFAULT_BASIN_LOCATION.lng);
  assert.ok(southEast.lat < DEFAULT_BASIN_LOCATION.lat);
  assert.ok(southEast.lng > DEFAULT_BASIN_LOCATION.lng);
});

test('projectNodeToLatLng relocates cleanly to arbitrary real-world coordinates (e.g. Cebu City)', () => {
  const cebu = { lat: 10.3157, lng: 123.8854 };
  const projected = projectNodeToLatLng({ x: 500, y: 120 }, cebu);
  assert.ok(projected.lat > cebu.lat && projected.lat < cebu.lat + 0.02);
  assert.equal(projected.lng, cebu.lng);
});

test('formatLatLngLabel formats hemispheres cleanly', () => {
  assert.equal(formatLatLngLabel(14.642, 121.104), '14.6420°N 121.1040°E');
  assert.equal(formatLatLngLabel(-33.8688, -151.2093), '33.8688°S 151.2093°W');
});
