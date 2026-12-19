import React, { useMemo, useState } from 'react';
import {
  Box,
  Check,
  Copy,
  Footprints,
  HeartPulse,
  Minus,
  Navigation,
  Plus,
  Power,
  Radar,
  Truck,
} from 'lucide-react';
import { CATCHMENT_NODES, ROAD_CORRIDORS } from '../engine/catchmentData';
import { computeEvacuationRoute } from '../engine/evacuationRouter';
import type { GeoLocationAnchor } from '../engine/geoProjection';
import type {
  EvacuationShelter,
  SimulationParams,
  SimulationResult,
} from '../types/agos';
import { CatchmentTwinCanvas, type StylizedTwinMode } from './CatchmentTwinCanvas';
import { LocationPopover } from './LocationPopover';

interface Props {
  basinLocation: GeoLocationAnchor;
  onChangeBasinLocation: (next: GeoLocationAnchor) => void;
  visualMode: StylizedTwinMode;
  onChangeVisualMode: (mode: StylizedTwinMode) => void;
  params: SimulationParams;
  simulation: SimulationResult;
  shelters: EvacuationShelter[];
  originNodeId: string;
  targetShelterId: string | 'auto';
  onChangeOrigin: (nodeId: string) => void;
  onChangeTargetShelter: (shelterId: string | 'auto') => void;
  onActivateAllMitigation: () => void;
  onUpdateShelter: (
    shelterId: string,
    occupiedBeds: number,
    status: EvacuationShelter['status']
  ) => Promise<void>;
}

const NODE_MAP = Object.fromEntries(CATCHMENT_NODES.map((n) => [n.id, n]));
const ROAD_MAP = Object.fromEntries(ROAD_CORRIDORS.map((r) => [r.id, r]));

export const EvacuationRouterView: React.FC<Props> = ({
  basinLocation,
  onChangeBasinLocation,
  visualMode,
  onChangeVisualMode,
  params,
  simulation,
  shelters,
  originNodeId,
  targetShelterId,
  onChangeOrigin,
  onChangeTargetShelter,
  onActivateAllMitigation,
  onUpdateShelter,
}) => {
  const [travelMode, setTravelMode] = useState<'vehicle' | 'foot'>('vehicle');
  const [copied, setCopied] = useState(false);

  const routeResult = useMemo(
    () => computeEvacuationRoute(originNodeId, targetShelterId, simulation, shelters),
    [originNodeId, targetShelterId, simulation, shelters]
  );

  const selected = routeResult.selectedOption;
  const originNode = NODE_MAP[originNodeId] ?? CATCHMENT_NODES[8];

  const handleAdjustOccupancy = (shelter: EvacuationShelter, delta: number) => {
    const nextBeds = Math.max(0, Math.min(shelter.capacity, shelter.occupiedBeds + delta));
    const nextStatus: EvacuationShelter['status'] =
      nextBeds >= shelter.capacity ? 'full' : shelter.status === 'full' ? 'open' : shelter.status;
    void onUpdateShelter(shelter.id, nextBeds, nextStatus);
  };

  const handleCycleStatus = (shelter: EvacuationShelter) => {
    const order: EvacuationShelter['status'][] = ['open', 'full', 'standby'];
    const nextStatus = order[(order.indexOf(shelter.status) + 1) % order.length];
    const nextBeds =
      nextStatus === 'full'
        ? shelter.capacity
        : Math.min(shelter.occupiedBeds, shelter.capacity - 10);
    void onUpdateShelter(shelter.id, Math.max(0, nextBeds), nextStatus);
  };

  const handleCopyDispatch = async () => {
    if (!selected || !selected.reachable) return;
    const steps =
      selected.roadIds.length === 0
        ? 'Origin hosts shelter directly.'
        : selected.roadIds
            .map((rid, i) => {
              const r = ROAD_MAP[rid];
              const depth = simulation.roads[rid]?.waterDepthM ?? 0;
              return `${i + 1}. ${r?.name ?? rid} (${r?.distanceKm.toFixed(1) ?? '0'}km, ${depth.toFixed(2)}m)`;
            })
            .join('\n');

    const text = [
      `EVACUATION DISPATCH — ${basinLocation.label}`,
      `Origin: ${originNode.code} ${originNode.name}`,
      `Target Shelter: ${selected.shelter.name} (${selected.remainingBeds} beds free)`,
      `Status: ${selected.safetyStatus.toUpperCase()} | Dist: ${selected.distanceKm.toFixed(1)}km | ETA (${travelMode === 'vehicle' ? 'Rescue 4x4' : 'Foot'}): ${travelMode === 'vehicle' ? selected.vehicleEtaMin : selected.walkingEtaMin} min`,
      `Corridors:`,
      steps,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="flex flex-col gap-3.5 lg:h-full lg:overflow-hidden">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            Evacuation Router
          </h1>
          <LocationPopover
            basinLocation={basinLocation}
            onChangeLocation={onChangeBasinLocation}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-mono text-zinc-400 tabular-nums px-2.5 py-1 rounded-lg bg-[#141417] border border-white/[0.06]">
            {simulation.summary.blockedRoadCount} blocked roads
          </span>
          <div
            role="group"
            aria-label="Travel mode"
            className="inline-flex items-center p-0.5 bg-[#141417] rounded-lg border border-white/[0.08] text-xs"
          >
            <button
              type="button"
              onClick={() => setTravelMode('vehicle')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                travelMode === 'vehicle'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Truck className="w-3.5 h-3.5" aria-hidden="true" />
              4x4
            </button>
            <button
              type="button"
              onClick={() => setTravelMode('foot')}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                travelMode === 'foot'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Footprints className="w-3.5 h-3.5" aria-hidden="true" />
              Foot
            </button>
          </div>
          <div
            role="group"
            aria-label="Evacuation map view mode"
            className="inline-flex items-center p-0.5 bg-[#141417] rounded-lg border border-white/[0.08] text-xs"
          >
            <button
              type="button"
              onClick={() => onChangeVisualMode('isometric')}
              aria-pressed={visualMode === 'isometric'}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                visualMode === 'isometric'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Box className="w-3.5 h-3.5" aria-hidden="true" />
              Isometric
            </button>
            <button
              type="button"
              onClick={() => onChangeVisualMode('radar')}
              aria-pressed={visualMode === 'radar'}
              className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                visualMode === 'radar'
                  ? 'bg-white text-zinc-950 font-semibold'
                  : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Radar className="w-3.5 h-3.5" aria-hidden="true" />
              Radar
            </button>
          </div>
        </div>
      </div>

      {/* Main Split: Route Solver + Map & Shelter Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-[316px_1fr] gap-4 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        <aside className="bg-[#111113] border border-white/[0.07] rounded-xl divide-y divide-white/[0.06] lg:h-full lg:overflow-y-auto agos-enter">
          <div className="p-4 space-y-3">
            <div>
              <label htmlFor="evac-origin-select" className="block text-[11px] text-zinc-400">
                Origin Sector
              </label>
              <select
                id="evac-origin-select"
                value={originNodeId}
                onChange={(e) => onChangeOrigin(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-[#09090B] border border-white/[0.08] text-zinc-100 rounded-lg focus:outline-none focus:border-white/30"
              >
                {CATCHMENT_NODES.map((node) => {
                  const tel = simulation.nodes[node.id];
                  return (
                    <option key={node.id} value={node.id} className="bg-[#141417]">
                      {node.code} — {node.name} ({tel.waterDepthM.toFixed(2)}m)
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label htmlFor="evac-shelter-select" className="block text-[11px] text-zinc-400">
                Target Shelter
              </label>
              <select
                id="evac-shelter-select"
                value={targetShelterId}
                onChange={(e) => onChangeTargetShelter(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-xs bg-[#09090B] border border-white/[0.08] text-zinc-100 rounded-lg focus:outline-none focus:border-white/30"
              >
                <option value="auto" className="bg-[#141417]">
                  Auto — Safest Open Shelter
                </option>
                {shelters.map((sh) => (
                  <option key={sh.id} value={sh.id} className="bg-[#141417]">
                    {sh.name} ({sh.capacity - sh.occupiedBeds} free)
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="p-4" data-testid="evacuation-route-summary">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-zinc-300 font-medium">
                <Navigation className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                Active Route
              </span>
              {selected && (
                <span
                  className={`font-mono font-semibold ${
                    selected.safetyStatus === 'clear'
                      ? 'text-emerald-400'
                      : selected.safetyStatus === 'caution'
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {selected.safetyStatus === 'clear'
                    ? '● Clear'
                    : selected.safetyStatus === 'caution'
                      ? '▲ Caution'
                      : '✖ Isolated'}
                </span>
              )}
            </div>

            {selected && selected.reachable ? (
              <div className="mt-3 space-y-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {selected.shelter.name}
                    </div>
                    <div className="text-[11px] font-mono text-zinc-500 tabular-nums">
                      Elev. {selected.shelter.elevationM}m · {selected.remainingBeds} beds free
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyDispatch()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1A1A1F] border border-white/[0.1] text-[11px] text-zinc-200 hover:text-white cursor-pointer shrink-0"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2 pt-3 border-t border-white/[0.06]">
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase font-mono">Distance</div>
                    <div className="mt-0.5 text-sm font-mono font-semibold text-white tabular-nums">
                      {selected.distanceKm.toFixed(1)} km
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase font-mono">
                      {travelMode === 'vehicle' ? '4x4 ETA' : 'Walk ETA'}
                    </div>
                    <div className="mt-0.5 text-sm font-mono font-semibold text-white tabular-nums">
                      {travelMode === 'vehicle' ? selected.vehicleEtaMin : selected.walkingEtaMin} min
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-zinc-500 uppercase font-mono">Max Depth</div>
                    <div
                      className={`mt-0.5 text-sm font-mono font-semibold tabular-nums ${
                        selected.maxWaterDepthM >= 0.25 ? 'text-amber-300' : 'text-emerald-400'
                      }`}
                    >
                      {selected.maxWaterDepthM.toFixed(2)}m
                    </div>
                  </div>
                </div>

                {/* Turn-by-Turn Corridors */}
                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-2">
                    Corridors ({selected.roadIds.length})
                  </div>
                  {selected.roadIds.length === 0 ? (
                    <p className="text-xs text-emerald-400">
                      Origin sector already hosts this shelter.
                    </p>
                  ) : (
                    <ol className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {selected.roadIds.map((roadId, idx) => {
                        const road = ROAD_MAP[roadId];
                        const rTel = simulation.roads[roadId];
                        const nextNode = NODE_MAP[selected.pathNodeIds[idx + 1]];
                        const depth = rTel?.waterDepthM ?? 0;
                        return (
                          <li
                            key={roadId}
                            className="flex items-center justify-between gap-2 text-xs px-2.5 py-1.5 rounded-lg bg-[#0C0C0E] border border-white/[0.05]"
                          >
                            <div className="min-w-0">
                              <div className="font-medium text-zinc-100 truncate">
                                {idx + 1}. {road?.name}
                              </div>
                              <div className="text-[10px] text-zinc-500 truncate">
                                → {nextNode?.name} · {road?.distanceKm.toFixed(1)}km
                              </div>
                            </div>
                            <span
                              className={`font-mono text-[11px] shrink-0 tabular-nums ${
                                rTel?.passability === 'caution' ? 'text-amber-400' : 'text-emerald-400'
                              }`}
                            >
                              {depth.toFixed(2)}m
                            </span>
                          </li>
                        );
                      })}
                    </ol>
                  )}
                </div>

                {/* Quick Alternative Shelter Comparison */}
                <div className="pt-3 border-t border-white/[0.06]">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-2">
                    Compare Shelters
                  </div>
                  <div className="space-y-1">
                    {routeResult.alternatives.map((opt) => {
                      const active = opt.shelter.id === selected.shelter.id;
                      const eta = travelMode === 'vehicle' ? opt.vehicleEtaMin : opt.walkingEtaMin;
                      return (
                        <button
                          key={opt.shelter.id}
                          type="button"
                          onClick={() => onChangeTargetShelter(opt.shelter.id)}
                          className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-left text-[11px] transition-colors cursor-pointer ${
                            active
                              ? 'bg-white/[0.08] text-white border border-white/[0.15]'
                              : 'bg-transparent text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-200 border border-transparent'
                          }`}
                        >
                          <span className="truncate font-medium">{opt.shelter.name}</span>
                          <span className="font-mono tabular-nums shrink-0 text-[10px]">
                            {opt.reachable ? `${opt.distanceKm.toFixed(1)}km · ${eta}m` : 'Blocked'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3 p-3.5 bg-rose-500/10 border border-rose-500/30 rounded-lg text-xs text-rose-200 space-y-2.5">
                <div className="font-semibold text-rose-300">
                  Exits from {originNode.name} submerged (&ge;0.45m).
                </div>
                <button
                  type="button"
                  onClick={onActivateAllMitigation}
                  className="w-full px-3 py-2 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Power className="w-3.5 h-3.5" aria-hidden="true" />
                  Engage All Pumps &amp; Gates
                </button>
              </div>
            )}
          </div>
        </aside>

        {/* Right Hero Map + Shelter Capacity Grid */}
        <div className="flex flex-col gap-3 min-w-0 lg:h-full lg:min-h-0 lg:overflow-hidden agos-enter">
          <CatchmentTwinCanvas
            basinLocation={basinLocation}
            visualMode={visualMode}
            simulation={simulation}
            params={params}
            selectedNodeId={originNodeId}
            onSelectNode={onChangeOrigin}
            showFlowParticles={false}
            showRoads={true}
            isPlaying={true}
            shelters={shelters}
            highlightedRoute={selected}
            originNodeId={originNodeId}
            className="lg:flex-1 lg:min-h-0 aspect-[16/10] lg:aspect-auto"
          />

          <section className="bg-[#111113] border border-white/[0.07] rounded-xl overflow-hidden shrink-0">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-white uppercase tracking-wider font-mono">
                Evacuation Shelters
              </h2>
              <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
                {shelters.reduce((s, sh) => s + Math.max(0, sh.capacity - sh.occupiedBeds), 0)} total beds free
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px bg-white/[0.05]">
              {shelters.map((shelter) => {
                const pct = Math.round((shelter.occupiedBeds / shelter.capacity) * 100);
                const remaining = shelter.capacity - shelter.occupiedBeds;
                const isAssigned = selected?.shelter.id === shelter.id && selected.reachable;
                return (
                  <div
                    key={shelter.id}
                    className={`p-3.5 bg-[#111113] space-y-2.5 ${
                      isAssigned ? 'ring-1 ring-inset ring-emerald-400/35 bg-[#131615]' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-white truncate">
                            {shelter.name}
                          </span>
                          {isAssigned && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">
                              Target
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex items-center gap-2 text-[10px] font-mono text-zinc-500">
                          <span>{shelter.nodeId}</span>
                          <span>·</span>
                          <span>{shelter.elevationM.toFixed(1)}m</span>
                          <span>·</span>
                          <span>Supplies {shelter.suppliesPct}%</span>
                          {shelter.hasMedicalPost && (
                            <span className="inline-flex items-center gap-0.5 text-emerald-400">
                              <HeartPulse className="w-3 h-3" aria-hidden="true" />
                              Med
                            </span>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleCycleStatus(shelter)}
                        className={`font-mono text-[11px] font-medium hover:underline cursor-pointer shrink-0 ${
                          shelter.status === 'open'
                            ? 'text-emerald-400'
                            : shelter.status === 'full'
                              ? 'text-rose-400'
                              : 'text-amber-400'
                        }`}
                      >
                        {shelter.status === 'open'
                          ? '● Open'
                          : shelter.status === 'full'
                            ? '✖ Full'
                            : '▲ Standby'}
                      </button>
                    </div>

                    {/* Live Capacity Bar + Controls */}
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="text-zinc-300">
                            {shelter.occupiedBeds}/{shelter.capacity} ({pct}%)
                          </span>
                          <span className="text-zinc-500">{remaining} free</span>
                        </div>
                        <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              pct >= 90
                                ? 'bg-rose-400'
                                : pct >= 70
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-400'
                            }`}
                            style={{ width: `${Math.min(100, pct)}%` }}
                          />
                        </div>
                      </div>

                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAdjustOccupancy(shelter, -25)}
                          aria-label={`Decrease occupancy at ${shelter.name} by 25`}
                          className="p-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] text-zinc-300 hover:text-white hover:border-white/25 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAdjustOccupancy(shelter, 25)}
                          aria-label={`Increase occupancy at ${shelter.name} by 25`}
                          className="p-1.5 rounded-lg border border-white/[0.08] bg-[#18181B] text-zinc-300 hover:text-white hover:border-white/25 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
