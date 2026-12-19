import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Droplets,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { CATCHMENT_NODES, STORM_PRESETS } from '../engine/catchmentData';
import type { GeoLocationAnchor } from '../engine/geoProjection';
import { generateHydrographSeries } from '../engine/hydrology';
import type {
  EvacuationShelter,
  FieldIncident,
  SimulationParams,
  SimulationResult,
} from '../types/agos';

interface Props {
  basinLocation: GeoLocationAnchor;
  params: SimulationParams;
  simulation: SimulationResult;
  incidents: FieldIncident[];
  shelters: EvacuationShelter[];
  operatorName: string;
  onSelectPreset: (presetId: string) => void;
  onLaunchTwin: () => void;
  onRunCrisisDrill: () => void;
  onJumpToEvacuation: (nodeId: string) => void;
  onNavigateTab: (tab: 'twin' | 'evacuation' | 'operations' | 'analytics') => void;
}

const TOTAL_PUMP_RATED_CMS = 66.5; // PS-01 (18.5) + PS-02 (22) + PS-03 (26)
const TOTAL_WEIR_RATED_CMS = 25.5; // FG-01 (11) + FG-02 (14.5)

export const DashboardHubView: React.FC<Props> = ({
  basinLocation,
  params,
  simulation,
  incidents,
  shelters,
  operatorName,
  onSelectPreset,
  onLaunchTwin,
  onRunCrisisDrill,
  onJumpToEvacuation,
  onNavigateTab,
}) => {
  const [selectedHour, setSelectedHour] = useState<number>(10);

  const hydrograph = useMemo(
    () => generateHydrographSeries(params, incidents),
    [params, incidents]
  );

  // Active preset match
  const activePreset =
    STORM_PRESETS.find(
      (p) => p.rainfallMmHr === params.rainfallMmHr && p.tideMeters === params.tideMeters
    ) ?? STORM_PRESETS[1];

  // Priority (highest water depth) station for bottom-right audit card
  const priorityStation = useMemo(() => {
    let worstNode = CATCHMENT_NODES[8];
    let worstDepth = -1;
    for (const n of CATCHMENT_NODES) {
      const d = simulation.nodes[n.id]?.waterDepthM ?? 0;
      if (d > worstDepth) {
        worstDepth = d;
        worstNode = n;
      }
    }
    return {
      node: worstNode,
      telemetry: simulation.nodes[worstNode.id],
    };
  }, [simulation]);

  // Shelter capacity stats for micro-tick vertical bar chart
  const totalBeds = shelters.reduce((sum, s) => sum + s.capacity, 0);
  const occupiedBeds = shelters.reduce((sum, s) => sum + s.occupiedBeds, 0);
  const freeBeds = Math.max(0, totalBeds - occupiedBeds);
  const freePct = totalBeds > 0 ? Math.round((freeBeds / totalBeds) * 100) : 0;

  // Pump & weir segmented allocation bar
  const totalWeirRetained =
    (simulation.nodes['N5']?.gateRetainedCms ?? 0) +
    (simulation.nodes['N10']?.gateRetainedCms ?? 0);
  const totalMitigationPool = TOTAL_PUMP_RATED_CMS + TOTAL_WEIR_RATED_CMS;
  const pumpSharePct = Math.min(
    100,
    Math.round((simulation.summary.totalPumpExtractionCms / totalMitigationPool) * 100)
  );
  const weirSharePct = Math.min(
    100 - pumpSharePct,
    Math.round((totalWeirRetained / totalMitigationPool) * 100)
  );
  const reserveSharePct = Math.max(0, 100 - pumpSharePct - weirSharePct);

  // Segmented 40-tick radial gauge for Basin Protection / Conveyance Efficiency
  const radialTickCount = 42;
  const activeRadialPct = Math.min(
    100,
    Math.max(12, Math.round(((14 - simulation.summary.floodedNodeCount) / 14) * 100))
  );
  const litTicks = Math.round((activeRadialPct / 100) * radialTickCount);

  // Hydrograph SVG geometry (clean monochrome silver area chart)
  const chartW = 700;
  const chartH = 172;
  const padL = 42;
  const padR = 24;
  const padT = 18;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;
  const maxFlow = Math.max(
    60,
    ...hydrograph.map((pt) => Math.max(pt.unmitigatedCms, pt.mitigatedCms))
  );

  const xForHour = (h: number) => padL + (h / 23) * plotW;
  const yForFlow = (cms: number) => padT + plotH - (cms / maxFlow) * plotH;

  const linePath = hydrograph
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForHour(pt.hour).toFixed(1)} ${yForFlow(pt.mitigatedCms).toFixed(1)}`
    )
    .join(' ');
  const unmitPath = hydrograph
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForHour(pt.hour).toFixed(1)} ${yForFlow(pt.unmitigatedCms).toFixed(1)}`
    )
    .join(' ');
  const areaPath = `${linePath} L ${xForHour(23).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xForHour(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const activePoint = hydrograph[selectedHour] ?? hydrograph[10];
  const activeX = xForHour(activePoint.hour);
  const activeY = yForFlow(activePoint.mitigatedCms);
  const tooltipOnLeft = activePoint.hour > 15;

  const pumpUtilPct = Math.round(
    (simulation.summary.totalPumpExtractionCms / TOTAL_PUMP_RATED_CMS) * 100
  );

  const activeClogs = incidents.filter((i) => i.status !== 'cleared').length;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[1fr_304px] lg:h-full">
      {/* CENTER PRIMARY TELEMETRY COLUMN */}
      <div className="p-5 flex flex-col justify-between gap-4 min-w-0 lg:h-full lg:overflow-y-auto">
        {/* Top Minimal Header & Controls Row */}
        <div className="flex flex-wrap xl:flex-nowrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white truncate">
              Overview
            </h1>
            <p className="mt-0.5 text-[11px] font-mono text-zinc-500 truncate">
              {basinLocation.label}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full xl:w-auto xl:shrink-0">
            {/* Storm Preset Selector Control */}
            <div className="relative">
              <label htmlFor="dash-preset-select" className="sr-only">
                Active storm scenario
              </label>
              <select
                id="dash-preset-select"
                value={activePreset.id}
                onChange={(e) => onSelectPreset(e.target.value)}
                className="appearance-none pl-2.5 pr-7 py-1.5 text-xs font-medium bg-[#141417] border border-white/[0.08] text-zinc-200 rounded-lg hover:border-white/20 focus:outline-none focus:border-white/30 cursor-pointer"
              >
                {STORM_PRESETS.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#141417] text-zinc-100">
                    {p.name}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
            </div>

            {/* Crisis Drill Trigger */}
            <button
              type="button"
              onClick={onRunCrisisDrill}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1C1C1F] border border-white/[0.1] text-zinc-100 rounded-lg hover:bg-white hover:text-zinc-950 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              Storm Drill
            </button>

            <button
              type="button"
              onClick={onLaunchTwin}
              aria-label="Open Digital Twin controls"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              Simulate
            </button>
          </div>
        </div>

        {/* Row 1: 3-Column Hairline-Separated KPI Strip (Reference Match) */}
        <section
          aria-label="Key hydrological performance indicators"
          className="grid grid-cols-1 sm:grid-cols-3 border-y border-white/[0.06] divide-y sm:divide-y-0 sm:divide-x divide-white/[0.06] agos-enter agos-delay-1"
        >
          <div className="py-4 sm:pr-6">
            <div className="text-xs text-zinc-500">Mitigation peak shaving</div>
            <div
              className="mt-1.5 text-2xl font-mono font-semibold text-white tabular-nums"
              data-testid="dash-kpi-shaving"
            >
              {simulation.summary.mitigationReductionPct.toFixed(1)}%
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-xs font-mono tabular-nums">
              <span className="inline-flex items-center gap-0.5 text-emerald-400">
                <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                {(
                  simulation.summary.unmitigatedPeakCms - simulation.summary.peakDischargeCms
                ).toFixed(1)}{' '}
                m³/s
              </span>
              <span className="text-zinc-500">vs unmitigated</span>
            </div>
          </div>

          <div className="py-4 sm:px-6">
            <div className="text-xs text-zinc-500">Active pump extraction</div>
            <div className="mt-1.5 text-2xl font-mono font-semibold text-white tabular-nums">
              {simulation.summary.totalPumpExtractionCms.toFixed(1)}{' '}
              <span className="text-sm font-normal text-zinc-500">m³/s</span>
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-xs font-mono tabular-nums">
              <span className="inline-flex items-center gap-0.5 text-emerald-400">
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                {pumpUtilPct}%
              </span>
              <span className="text-zinc-500">
                across {simulation.summary.activePumpCount} of 3 stations
              </span>
            </div>
          </div>

          <div className="py-4 sm:pl-6">
            <div className="text-xs text-zinc-500">Max street inundation</div>
            <div
              className="mt-1.5 text-2xl font-mono font-semibold text-white tabular-nums"
              data-testid="dash-kpi-depth"
            >
              {simulation.summary.maxDepthM.toFixed(2)}{' '}
              <span className="text-sm font-normal text-zinc-500">m</span>
            </div>
            <div className="mt-1.5 flex items-center gap-1 text-xs font-mono tabular-nums">
              <span
                className={
                  simulation.summary.floodedNodeCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                }
              >
                {simulation.summary.floodedNodeCount > 0
                  ? `▲ ${simulation.summary.floodedNodeCount} critical`
                  : '● All nominal'}
              </span>
              <span className="text-zinc-500">
                · {simulation.summary.blockedRoadCount} blocked roads
              </span>
            </div>
          </div>
        </section>

        {/* Row 2: Signature Monochrome Hydrograph Area Chart */}
        <section aria-label="24-hour basin discharge hydrograph" className="space-y-3 agos-enter agos-delay-2">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div
                className="text-3xl font-mono font-semibold tracking-tight text-white tabular-nums"
                data-testid="dash-peak-cms"
              >
                {activePoint.mitigatedCms.toFixed(1)}{' '}
                <span className="text-base font-normal text-zinc-500">m³/s</span>
              </div>
              <div className="mt-0.5 text-xs text-zinc-500">
                24-hour mitigated basin discharge · hover or click any hour to inspect storm crest
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
              <span className="text-emerald-400">
                ● −{simulation.summary.mitigationReductionPct.toFixed(1)}% peak attenuation
              </span>
              <span className="text-zinc-600">over 24h profile</span>
            </div>
          </div>

          <div className="relative w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="w-full min-w-[540px] h-auto"
              role="img"
              aria-label="Interactive 24-hour catchment discharge area chart"
            >
              <defs>
                <linearGradient id="agosCarbonArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Subtle horizontal grid hairlines */}
              {[0, 0.25, 0.5, 0.75, 1].map((f) => {
                const y = padT + plotH * (1 - f);
                const labelVal = Math.round(maxFlow * f);
                return (
                  <g key={f}>
                    <line
                      x1={padL}
                      x2={chartW - padR}
                      y1={y}
                      y2={y}
                      stroke="rgba(255,255,255,0.06)"
                      strokeWidth="1"
                    />
                    <text
                      x={padL - 10}
                      y={y + 3.5}
                      textAnchor="end"
                      className="fill-zinc-500 text-[10px] font-mono"
                    >
                      {labelVal}
                    </text>
                  </g>
                );
              })}

              {/* Subtle unmitigated baseline ghost dashed line */}
              <path
                d={unmitPath}
                fill="none"
                stroke="rgba(255,255,255,0.22)"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />

              {/* Monochrome area fill & crisp animated silver curve */}
              <path d={areaPath} fill="url(#agosCarbonArea)" />
              <path
                d={linePath}
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="1.8"
                className="agos-curve-draw"
              />

              {/* Vertical hairline cursor for active hour */}
              <line
                x1={activeX}
                x2={activeX}
                y1={padT}
                y2={padT + plotH}
                stroke="rgba(255,255,255,0.28)"
                strokeWidth="1"
              />

              {/* Active point glowing ring */}
              <circle
                cx={activeX}
                cy={activeY}
                r="6"
                fill="rgba(255,255,255,0.18)"
              />
              <circle
                cx={activeX}
                cy={activeY}
                r="3.2"
                fill="#ffffff"
              />

              {/* Floating dark telemetry tooltip matching reference */}
              <g
                transform={`translate(${
                  tooltipOnLeft ? Math.max(padL + 6, activeX - 184) : Math.min(chartW - padR - 178, activeX + 12)
                }, ${Math.max(padT + 4, Math.min(padT + plotH - 58, activeY - 22))})`}
              >
                <rect
                  width="172"
                  height="54"
                  rx="8"
                  fill="#18181b"
                  stroke="rgba(255,255,255,0.12)"
                  strokeWidth="1"
                />
                <text x="12" y="17" className="fill-zinc-400 text-[10px] font-mono">
                  {activePoint.label} · {activePoint.rainfallMmHr} mm/hr
                </text>
                <text x="12" y="34" className="fill-white text-[11px] font-mono font-semibold">
                  Mitigated {activePoint.mitigatedCms.toFixed(1)} m³/s
                </text>
                <text x="12" y="47" className="fill-zinc-500 text-[9.5px] font-mono">
                  Baseline {activePoint.unmitigatedCms.toFixed(1)} m³/s
                </text>
              </g>

              {/* X-axis ticks + signature crisp WHITE active hour capsule */}
              {hydrograph.map((pt) => {
                const cx = xForHour(pt.hour);
                const isSelected = pt.hour === activePoint.hour;
                const showLabel = pt.hour % 4 === 0 || isSelected;
                return (
                  <g key={pt.hour}>
                    {isSelected ? (
                      <g transform={`translate(${cx - 24}, ${chartH - 22})`}>
                        <rect width="48" height="20" rx="10" fill="#ffffff" />
                        <text
                          x="24"
                          y="13.5"
                          textAnchor="middle"
                          className="fill-zinc-950 text-[10px] font-mono font-semibold"
                        >
                          {pt.label}
                        </text>
                      </g>
                    ) : (
                      showLabel && (
                        <text
                          x={cx}
                          y={chartH - 8}
                          textAnchor="middle"
                          className="fill-zinc-500 text-[10px] font-mono"
                        >
                          {pt.label}
                        </text>
                      )
                    )}
                    <rect
                      x={cx - plotW / 46}
                      y={padT}
                      width={plotW / 23}
                      height={plotH + 26}
                      fill="transparent"
                      className="cursor-pointer"
                      onMouseEnter={() => setSelectedHour(pt.hour)}
                      onClick={() => setSelectedHour(pt.hour)}
                    />
                  </g>
                );
              })}
            </svg>
          </div>
        </section>

        {/* Row 3: Bottom 2-Column Hydrological Advisory & Segmented Capacity Allocation */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-5 border-t border-white/[0.06] agos-enter agos-delay-3">
          {/* Left: Hydrological Engineering Advisory */}
          <div className="flex flex-col justify-between gap-4 md:pr-6 md:border-r md:border-white/[0.06]">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                <Droplets className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
                Hydrological Advisory
              </span>
              <button
                type="button"
                onClick={onLaunchTwin}
                className="text-zinc-400 hover:text-white transition-colors inline-flex items-center gap-1 cursor-pointer"
              >
                Open Digital Twin
                <ArrowRight className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>

            <p className="text-base sm:text-lg leading-snug text-zinc-400 font-normal">
              Active pumping stations cut basin peak discharge by{' '}
              <span className="text-white font-semibold">
                {simulation.summary.mitigationReductionPct.toFixed(1)}% under {activePreset.name}
              </span>
              {activeClogs > 0
                ? ` while ${activeClogs} active culvert clogs restrict downstream flow.`
                : ' with all drainage trunk junctions clear.'}
            </p>
          </div>

          {/* Right: Segmented Horizontal Mitigation Capacity Bar (Reference Match) */}
          <div className="flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs text-zinc-500">Hydraulic mitigation utilization</div>
                <div className="mt-1 text-2xl font-mono font-semibold text-white tabular-nums">
                  {(simulation.summary.totalPumpExtractionCms + totalWeirRetained).toFixed(1)}{' '}
                  <span className="text-xs font-normal text-zinc-500">
                    / {totalMitigationPool.toFixed(1)} m³/s
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={onLaunchTwin}
                className="text-xs text-zinc-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Manage Actuators
              </button>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500 tabular-nums">
                <span>{pumpSharePct}%</span>
                <span>{weirSharePct}%</span>
                <span>{reserveSharePct}%</span>
              </div>

              {/* 3-segment monochrome pill bar */}
              <div className="flex items-center gap-1.5 h-2.5">
                <div
                  className="h-full rounded-full bg-zinc-200 transition-all duration-300"
                  style={{ width: `${Math.max(6, pumpSharePct)}%` }}
                />
                <div
                  className="h-full rounded-full bg-zinc-500 transition-all duration-300"
                  style={{ width: `${Math.max(6, weirSharePct)}%` }}
                />
                <div
                  className="h-full rounded-full bg-zinc-800 flex-1 transition-all duration-300"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-200" />
                  Pumps active
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-500" />
                  Weirs detaining
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
                  Reserve headroom
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* RIGHT TELEMETRY RAIL (316px fixed on desktop, exact 3-widget reference layout) */}
      <aside className="border-t xl:border-t-0 xl:border-l border-white/[0.06] p-5 flex flex-col justify-between gap-4 lg:h-full lg:overflow-y-auto bg-[#0B0B0D] agos-enter agos-delay-2">
        {/* Widget 1: Segmented Radial Tick Arc Gauge */}
        <section aria-label="Basin resilience radial gauge" className="flex flex-col items-center">
          <div className="relative w-44 h-36 flex items-center justify-center">
            <svg viewBox="0 0 220 185" className="w-full h-full" aria-hidden="true">
              {Array.from({ length: radialTickCount }).map((_, idx) => {
                // Arc spans 240 degrees (-210 deg to +30 deg)
                const startDeg = -210;
                const endDeg = 30;
                const deg = startDeg + (idx / (radialTickCount - 1)) * (endDeg - startDeg);
                const rad = (deg * Math.PI) / 180;
                const cx = 110;
                const cy = 112;
                const rInner = 68;
                const rOuter = 86;
                const x1 = cx + Math.cos(rad) * rInner;
                const y1 = cy + Math.sin(rad) * rInner;
                const x2 = cx + Math.cos(rad) * rOuter;
                const y2 = cy + Math.sin(rad) * rOuter;
                const isLit = idx < litTicks;
                return (
                  <line
                    key={idx}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={isLit ? '#d4d4d8' : '#27272a'}
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  />
                );
              })}
            </svg>

            <div className="absolute inset-0 flex flex-col items-center justify-center pt-7 text-center">
              <span className="text-[11px] text-zinc-500">Stations Nominal</span>
              <span className="mt-0.5 text-xl font-mono font-semibold text-white tabular-nums">
                {activeRadialPct}%
              </span>
              <span className="text-[11px] font-mono text-zinc-400 tabular-nums">
                {14 - simulation.summary.floodedNodeCount} / 14 clear
              </span>
            </div>
          </div>

          <div className="flex items-center gap-4 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-300" />
              Nominal ({14 - simulation.summary.floodedNodeCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
              Critical ({simulation.summary.floodedNodeCount})
            </span>
          </div>

          <button
            type="button"
            onClick={onLaunchTwin}
            className="mt-4 w-full py-2 px-3 text-xs font-medium bg-[#18181B] border border-white/[0.08] text-zinc-200 rounded-lg hover:bg-[#222226] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Inspect Digital Twin
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>

        {/* Widget 2: Vertical Micro-Tick Bar Strip (Reference Active Customers Match) */}
        <section
          aria-label="Evacuation shelter availability"
          className="pt-5 border-t border-white/[0.06] space-y-3"
        >
          <div className="flex items-baseline justify-between">
            <div>
              <div className="text-xs text-zinc-500">Available shelter beds</div>
              <div className="mt-1 text-2xl font-mono font-semibold text-white tabular-nums">
                {freeBeds.toLocaleString()}
              </div>
            </div>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">{freePct}% free</span>
          </div>

          {/* 36 crisp vertical micro-ticks matching reference histogram */}
          <div
            className="grid grid-cols-[repeat(36,minmax(0,1fr))] gap-[2px] h-7 items-end"
            aria-hidden="true"
          >
            {Array.from({ length: 36 }).map((_, idx) => {
              const filled = idx < Math.round((freePct / 100) * 36);
              return (
                <div
                  key={idx}
                  className={`h-full rounded-[1px] ${
                    filled ? 'bg-zinc-300' : 'bg-zinc-800'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-zinc-500">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-300" />
                Open ({freeBeds})
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-zinc-700" />
                Occupied ({occupiedBeds})
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('evacuation')}
              className="text-zinc-300 hover:text-white cursor-pointer"
            >
              Shelters →
            </button>
          </div>
        </section>

        {/* Widget 3: Priority Risk Station Key-Value Audit Card (Reference Bottom-Right Match) */}
        <section
          aria-label="Priority risk station audit"
          className="pt-5 border-t border-white/[0.06] space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium text-zinc-200">Priority Risk Station</h2>
            <span className="text-[11px] font-mono text-zinc-500">
              {priorityStation.node.code}
            </span>
          </div>

          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-zinc-500">Station:</dt>
              <dd className="text-zinc-100 font-medium truncate">{priorityStation.node.name}</dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-zinc-500">Water depth:</dt>
              <dd className="font-mono text-white font-semibold tabular-nums">
                {priorityStation.telemetry.waterDepthM.toFixed(2)} m
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-zinc-500">Manning load:</dt>
              <dd className="font-mono text-zinc-200 tabular-nums">
                {(priorityStation.telemetry.utilizationRatio * 100).toFixed(0)}% ·{' '}
                {priorityStation.telemetry.totalLoadCms.toFixed(1)} m³/s
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-zinc-500">Status:</dt>
              <dd
                className={`font-mono text-[11px] font-semibold ${
                  priorityStation.telemetry.riskLevel === 'critical'
                    ? 'text-rose-400'
                    : priorityStation.telemetry.riskLevel === 'advisory'
                      ? 'text-amber-400'
                      : 'text-emerald-400'
                }`}
              >
                {priorityStation.telemetry.riskLevel === 'critical'
                  ? '✖ Critical'
                  : priorityStation.telemetry.riskLevel === 'advisory'
                    ? '▲ Advisory'
                    : '● Nominal'}
              </dd>
            </div>
          </dl>

          <button
            type="button"
            onClick={() => onJumpToEvacuation(priorityStation.node.id)}
            className="w-full py-2 px-3 text-xs font-medium bg-[#18181B] border border-white/[0.08] text-zinc-200 rounded-lg hover:bg-[#222226] hover:text-white transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Compute Evacuation Route
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </section>
      </aside>
    </div>
  );
};
