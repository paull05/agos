import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Crosshair, Loader2, MapPin } from 'lucide-react';
import {
  DEFAULT_BASIN_LOCATION,
  formatLatLngLabel,
  type GeoLocationAnchor,
} from '../engine/geoProjection';

interface Props {
  basinLocation: GeoLocationAnchor;
  onChangeLocation: (next: GeoLocationAnchor) => void;
}

const CALIBRATED_BASINS: GeoLocationAnchor[] = [
  DEFAULT_BASIN_LOCATION,
  {
    lat: 11.005,
    lng: 124.6075,
    label: 'Leyte — Ormoc (Anilao–Malbasag)',
    source: 'search',
  },
  {
    lat: 10.6785,
    lng: 124.8006,
    label: 'Leyte — Baybay Coastal Basin',
    source: 'search',
  },
  {
    lat: 11.1575,
    lng: 125.0155,
    label: 'Leyte — Palo–Tanauan Floodplain',
    source: 'search',
  },
  {
    lat: 10.3157,
    lng: 123.8854,
    label: 'Cebu — Guadalupe Basin',
    source: 'search',
  },
  {
    lat: 14.642,
    lng: 121.104,
    label: 'Metro Manila — Marikina Basin',
    source: 'search',
  },
];

export const LocationPopover: React.FC<Props> = ({
  basinLocation,
  onChangeLocation,
}) => {
  const [open, setOpen] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsNotice, setGpsNotice] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleLocateMe = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsNotice('GPS geolocation is unavailable in this browser.');
      return;
    }
    setGpsLoading(true);
    setGpsNotice(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        onChangeLocation({
          lat: Number(latitude.toFixed(5)),
          lng: Number(longitude.toFixed(5)),
          label: `My Location (${formatLatLngLabel(latitude, longitude)})`,
          source: 'gps',
        });
        setGpsLoading(false);
        setOpen(false);
      },
      () => {
        setGpsLoading(false);
        setGpsNotice('GPS access declined. Choose a Philippine urban basin below.');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Select catchment location or use current GPS"
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#141417] border border-white/[0.08] hover:border-white/20 text-xs text-zinc-200 transition-colors cursor-pointer whitespace-nowrap max-w-[260px]"
      >
        <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
        <span className="truncate">{basinLocation.label}</span>
        <ChevronDown className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute right-0 sm:left-0 mt-1.5 w-64 z-40 rounded-xl bg-[#141417] border border-white/[0.1] p-1.5 shadow-2xl agos-enter">
          <button
            type="button"
            onClick={handleLocateMe}
            disabled={gpsLoading}
            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 disabled:opacity-60 text-xs font-semibold transition-colors cursor-pointer"
          >
            {gpsLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            {gpsLoading ? 'Detecting GPS...' : 'Use My Current Location'}
          </button>

          {gpsNotice && (
            <p className="px-2 pt-2 text-[11px] text-amber-300 leading-snug">{gpsNotice}</p>
          )}

          <div className="mt-2 pt-2 border-t border-white/[0.06] space-y-0.5">
            <div className="px-2 py-1 text-[10px] font-mono text-zinc-500">
              Philippine Urban Basins
            </div>
            {CALIBRATED_BASINS.map((basin) => {
              const active = basinLocation.label === basin.label;
              return (
                <button
                  key={basin.label}
                  type="button"
                  onClick={() => {
                    onChangeLocation(basin);
                    setOpen(false);
                    setGpsNotice(null);
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left text-xs transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#222226] text-white font-medium'
                      : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <span className="truncate">{basin.label}</span>
                </button>
              );
            })}
            <p className="px-2 pt-2 text-[10px] text-zinc-500 leading-relaxed border-t border-white/[0.05] mt-1.5">
              Uses the 14-node Leyte (Tacloban–Palo) parametric drainage topology anchored to the selected coordinates.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
