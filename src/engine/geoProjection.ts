import type { CatchmentNode } from '../types/agos';

export interface GeoLocationAnchor {
  lat: number;
  lng: number;
  label: string;
  source: 'default' | 'gps' | 'search';
}

export const DEFAULT_BASIN_LOCATION: GeoLocationAnchor = {
  lat: 11.2447,
  lng: 125.0038,
  label: 'Leyte — Tacloban–Palo Basin',
  source: 'default',
};

const LOGICAL_CENTER_X = 500;
const LOGICAL_CENTER_Y = 310;

// Span of the simulated urban sub-basin around any real-world location:
// ~3.6 km East-West, ~2.3 km North-South so neighborhood streets & rivers remain legible at zoom 14.5
const BASIN_HEIGHT_DEG = 0.021; // ~2.33 km
const BASIN_WIDTH_KM = 3.6;

/**
 * Projects a normalized AGOS catchment node (logical 1000x620) onto real-world
 * latitude/longitude coordinates anchored around any target geographic center.
 */
export function projectNodeToLatLng(
  node: Pick<CatchmentNode, 'x' | 'y'>,
  anchor: Pick<GeoLocationAnchor, 'lat' | 'lng'>
): { lat: number; lng: number } {
  const nx = (node.x - LOGICAL_CENTER_X) / 1000; // -0.5 .. +0.5
  const ny = (LOGICAL_CENTER_Y - node.y) / 620; // +0.5 (north) .. -0.5 (south)

  const latOffset = ny * BASIN_HEIGHT_DEG;
  const clampedLatRad = (Math.max(-80, Math.min(80, anchor.lat)) * Math.PI) / 180;
  const kmPerDegLng = Math.max(15, 111.32 * Math.cos(clampedLatRad));
  const basinWidthDeg = BASIN_WIDTH_KM / kmPerDegLng;
  const lngOffset = nx * basinWidthDeg;

  return {
    lat: Number((anchor.lat + latOffset).toFixed(6)),
    lng: Number((anchor.lng + lngOffset).toFixed(6)),
  };
}

/**
 * Formats coordinates as clean engineering degree strings (e.g., 14.6420°N 121.1040°E).
 */
export function formatLatLngLabel(lat: number, lng: number): string {
  const ns = lat >= 0 ? '°N' : '°S';
  const ew = lng >= 0 ? '°E' : '°W';
  return `${Math.abs(lat).toFixed(4)}${ns} ${Math.abs(lng).toFixed(4)}${ew}`;
}
