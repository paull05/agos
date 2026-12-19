import React, { useMemo, useState } from 'react';
import { Download, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { CATCHMENT_NODES } from '../engine/catchmentData';
import { generateHydrographSeries } from '../engine/hydrology';
import type {
  FieldIncident,
  SavedScenario,
  SimulationParams,
  SimulationResult,
} from '../types/agos';

interface Props {
  params: SimulationParams;
  simulation: SimulationResult;
  incidents: FieldIncident[];
  scenarios: SavedScenario[];
  onLoadScenario: (scenario: SavedScenario) => void;
  onDeleteScenario: (scenarioId: string) => Promise<void>;
}

export const AnalyticsReportView: React.FC<Props> = ({
  params,
  simulation,
  incidents,
  scenarios,
  onLoadScenario,
  onDeleteScenario,
}) => {
  const [hoveredHour, setHoveredHour] = useState<number | null>(10);
  const [sortField, setSortField] = useState<'depth' | 'load' | 'util'>('depth');

  const hydrograph = useMemo(
    () => generateHydrographSeries(params, incidents),
    [params, incidents]
  );

  const maxFlow = Math.max(
    40,
    ...hydrograph.map((p) => Math.max(p.unmitigatedCms, p.mitigatedCms))
  );
  const maxRain = Math.max(20, ...hydrograph.map((p) => p.rainfallMmHr));

  const chartW = 860;
  const chartH = 265;
  const padL = 54;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const xForHour = (h: number) => padL + (h / 23) * plotW;
  const yForFlow = (cms: number) => padT + plotH - (cms / maxFlow) * plotH;

  const unmitPath = hydrograph
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForHour(pt.hour).toFixed(1)} ${yForFlow(pt.unmitigatedCms).toFixed(1)}`
    )
    .join(' ');
  const mitPath = hydrograph
    .map(
      (pt, i) =>
        `${i === 0 ? 'M' : 'L'} ${xForHour(pt.hour).toFixed(1)} ${yForFlow(pt.mitigatedCms).toFixed(1)}`
    )
    .join(' ');
  const mitArea = `${mitPath} L ${xForHour(23).toFixed(1)} ${(padT + plotH).toFixed(1)} L ${xForHour(0).toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

  const activePoint = hydrograph[hoveredHour ?? 10] ?? hydrograph[10];
  const activeDelta = Math.max(0, activePoint.unmitigatedCms - activePoint.mitigatedCms);

  const sortedNodes = useMemo(() => {
    return [...CATCHMENT_NODES].sort((a, b) => {
      const ta = simulation.nodes[a.id];
      const tb = simulation.nodes[b.id];
      if (sortField === 'load') return tb.totalLoadCms - ta.totalLoadCms;
      if (sortField === 'util') return tb.utilizationRatio - ta.utilizationRatio;
      return tb.waterDepthM - ta.waterDepthM;
    });
  }, [simulation, sortField]);

  const handleExportCsv = () => {
    const header = [
      'Code',
      'Node Name',
      'District',
      'Elevation (m)',
      'Local Runoff (m3/s)',
      'Total Load (m3/s)',
      'Manning Capacity (m3/s)',
      'Effective Siltation (%)',
      'Pump/Gate Shaved (m3/s)',
      'Water Depth (m)',
      'Risk Status',
    ];
    const rows = sortedNodes.map((n) => {
      const t = simulation.nodes[n.id];
      return [
        n.code,
        `"${n.name}"`,
        `"${n.district}"`,
        n.elevationM.toFixed(1),
        t.localRunoffCms.toFixed(2),
        t.totalLoadCms.toFixed(2),
        t.effectiveCapacityCms.toFixed(2),
        t.effectiveSiltationPct.toFixed(1),
        (t.pumpDivertedCms + t.gateRetainedCms).toFixed(2),
        t.waterDepthM.toFixed(2),
        t.riskLevel,
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agos-hydrology-report-${params.rainfallMmHr}mmhr.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-4 lg:h-full lg:overflow-y-auto pr-0.5">
      {/* Clean Open Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 print-surface">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            Analytics
          </h1>
        </div>
        <div className="flex items-center gap-2 no-print">
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2 text-xs font-medium bg-[#141417] border border-white/[0.08] text-zinc-200 rounded-lg hover:border-white/20 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" aria-hidden="true" />
            Print Brief
          </button>
        </div>
      </div>

      {/* 24-Hour Dual-Curve Hydrograph & Rainfall Hyetograph */}
      <section className="bg-[#111113] border border-white/[0.07] rounded-xl p-5 print-surface agos-enter agos-delay-1">
        <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-white/[0.06]">
          <div>
            <h2 className="text-sm font-semibold text-white">
              24-Hour Rainfall-Runoff Hydrograph (Unmitigated vs. Mitigated Discharge)
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Peak rainfall {params.rainfallMmHr} mm/hr · Tide {params.tideMeters.toFixed(1)}m · {simulation.summary.activePumpCount} active pumps
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
            <span className="text-zinc-400">
              {activePoint.label} · Rain {activePoint.rainfallMmHr} mm/hr
            </span>
            <span className="text-rose-400">
              --- Unmitigated {activePoint.unmitigatedCms.toFixed(1)} m³/s
            </span>
            <span className="text-white font-semibold">
              — Mitigated {activePoint.mitigatedCms.toFixed(1)} m³/s
            </span>
            <span className="text-emerald-400">
              (Shaved −{activeDelta.toFixed(1)} m³/s)
            </span>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full min-w-[620px] h-auto"
            role="img"
            aria-label="24-hour hydrological discharge comparison chart"
          >
            <defs>
              <linearGradient id="analyticsMonochromeFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.14" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            {/* Horizontal grid lines */}
            {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
              const y = padT + plotH * (1 - frac);
              const val = Math.round(maxFlow * frac);
              return (
                <g key={frac}>
                  <line
                    x1={padL}
                    x2={chartW - padR}
                    y1={y}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="1"
                  />
                  <text
                    x={padL - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="fill-zinc-500 text-[10px] font-mono"
                  >
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Subtle rainfall hyetograph bars */}
            {hydrograph.map((pt) => {
              const barH = (pt.rainfallMmHr / maxRain) * (plotH * 0.45);
              const cx = xForHour(pt.hour);
              return (
                <rect
                  key={`rain-${pt.hour}`}
                  x={cx - 8}
                  y={padT + plotH - barH}
                  width={16}
                  height={barH}
                  rx="2"
                  fill={
                    hoveredHour === pt.hour
                      ? 'rgba(255, 255, 255, 0.22)'
                      : 'rgba(255, 255, 255, 0.08)'
                  }
                />
              );
            })}

            {/* Shaded mitigated area */}
            <path d={mitArea} fill="url(#analyticsMonochromeFill)" />

            {/* Unmitigated baseline curve (dashed crimson) */}
            <path
              d={unmitPath}
              fill="none"
              stroke="#fb7185"
              strokeWidth="1.8"
              strokeDasharray="5 4"
            />

            {/* Mitigated curve (solid crisp silver-white) */}
            <path d={mitPath} fill="none" stroke="#f4f4f5" strokeWidth="2.2" />

            {/* Active crosshair */}
            {activePoint && (
              <g>
                <line
                  x1={xForHour(activePoint.hour)}
                  x2={xForHour(activePoint.hour)}
                  y1={padT}
                  y2={padT + plotH}
                  stroke="rgba(255,255,255,0.28)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <circle
                  cx={xForHour(activePoint.hour)}
                  cy={yForFlow(activePoint.unmitigatedCms)}
                  r="3.8"
                  fill="#fb7185"
                />
                <circle
                  cx={xForHour(activePoint.hour)}
                  cy={yForFlow(activePoint.mitigatedCms)}
                  r="4.5"
                  fill="#ffffff"
                  stroke="#09090b"
                  strokeWidth="1.5"
                />
              </g>
            )}

            {/* X-axis ticks + signature active white capsule */}
            {hydrograph.map((pt) => {
              const cx = xForHour(pt.hour);
              const isSelected = pt.hour === activePoint.hour;
              return (
                <g key={`x-${pt.hour}`}>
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
                    pt.hour % 3 === 0 && (
                      <text
                        x={cx}
                        y={chartH - 10}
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
                    height={plotH + 24}
                    fill="transparent"
                    className="cursor-crosshair"
                    onMouseEnter={() => setHoveredHour(pt.hour)}
                    onClick={() => setHoveredHour(pt.hour)}
                  />
                </g>
              );
            })}

            <text
              x={14}
              y={padT + plotH / 2}
              transform={`rotate(-90 14 ${padT + plotH / 2})`}
              textAnchor="middle"
              className="fill-zinc-500 text-[10px] font-mono"
            >
              DISCHARGE (m³/s)
            </text>
          </svg>
        </div>
      </section>

      {/* Saved Defense Benchmark Scenarios + Engineering Equations */}
      <div className="grid grid-cols-1 xl:grid-cols-[1fr_360px] gap-6 items-start">
        <section className="bg-[#111113] border border-white/[0.07] rounded-xl overflow-hidden print-surface">
          <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">
              Saved Simulation Benchmark Scenarios ({scenarios.length})
            </h2>
            <span className="text-xs text-zinc-500">
              Load any saved run into the Digital Twin for live comparison.
            </span>
          </div>
          {scenarios.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-500">
              No saved scenarios yet. Save a benchmark from the Digital Twin left panel.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-[#0D0D0F] text-zinc-500 font-medium">
                    <th className="py-2.5 px-4">Scenario Name</th>
                    <th className="py-2.5 px-4 text-right">Rain / Tide</th>
                    <th className="py-2.5 px-4 text-right">Peak Q</th>
                    <th className="py-2.5 px-4 text-right">Critical Nodes</th>
                    <th className="py-2.5 px-4 text-right no-print">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.05]">
                  {scenarios.map((sc) => (
                    <tr key={sc.id} className="hover:bg-white/[0.03]">
                      <td className="py-3 px-4 font-semibold text-zinc-100">{sc.name}</td>
                      <td className="py-3 px-4 text-right font-mono text-zinc-400 tabular-nums">
                        {sc.rainfallMmHr} mm/hr · {sc.tideMeters.toFixed(1)}m
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-white tabular-nums">
                        {sc.peakDischargeCms.toFixed(1)} m³/s
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        <span
                          className={
                            sc.floodedNodeCount > 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400'
                          }
                        >
                          {sc.floodedNodeCount} nodes
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onLoadScenario(sc)}
                            aria-label={`Load scenario ${sc.name}`}
                            className="px-2.5 py-1 rounded-lg border border-white/[0.08] bg-[#18181B] text-zinc-200 hover:bg-white hover:text-zinc-950 transition-colors inline-flex items-center gap-1 font-medium cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" aria-hidden="true" />
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={() => void onDeleteScenario(sc.id)}
                            aria-label={`Delete scenario ${sc.name}`}
                            className="p-1.5 rounded-lg border border-white/[0.08] text-zinc-500 hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <aside className="bg-[#111113] border border-white/[0.07] rounded-xl p-5 space-y-4 print-surface">
          <h2 className="text-sm font-semibold text-white">Hydrology Model</h2>
          <div className="divide-y divide-white/[0.06] text-xs leading-relaxed">
            <div className="pb-3.5">
              <div className="font-medium text-zinc-200">01. Rational Method Runoff</div>
              <div className="mt-1 font-mono text-[11px] text-white">
                Q = (C · i · A) / 360 [m³/s]
              </div>
              <p className="mt-1 text-zinc-500">
                Maps sub-basin imperviousness, rainfall intensity, and area to surface runoff.
              </p>
            </div>
            <div className="py-3.5">
              <div className="font-medium text-zinc-200">02. Manning Conveyance</div>
              <div className="mt-1 font-mono text-[11px] text-white">
                Q_cap = (1/n) · A · R_h^(2/3) · S^(1/2) · (1 − s)
              </div>
              <p className="mt-1 text-zinc-500">
                Derates culvert capacity from baseline siltation and active field clogs.
              </p>
            </div>
            <div className="pt-3.5">
              <div className="font-medium text-zinc-200">03. Flood-Aware Dijkstra</div>
              <div className="mt-1 font-mono text-[11px] text-emerald-400">
                w(e) = d_km · (2.8 if 0.15–0.45m; ∞ if &ge;0.45m)
              </div>
              <p className="mt-1 text-zinc-500">
                Removes impassable corridors and routes to optimal open shelters.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Node Vulnerability Ranking Matrix */}
      <section className="bg-[#111113] border border-white/[0.07] rounded-xl overflow-hidden print-surface">
        <div className="px-5 py-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">
            Catchment Node Vulnerability Matrix (14 Stations)
          </h2>
          <div className="inline-flex items-center p-0.5 bg-[#09090B] rounded-lg border border-white/[0.07] text-xs no-print">
            <button
              type="button"
              onClick={() => setSortField('depth')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                sortField === 'depth' ? 'bg-[#1C1C1F] text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Sort by Depth
            </button>
            <button
              type="button"
              onClick={() => setSortField('util')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                sortField === 'util' ? 'bg-[#1C1C1F] text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Sort by Utilization
            </button>
            <button
              type="button"
              onClick={() => setSortField('load')}
              className={`px-2.5 py-1 rounded-md font-medium cursor-pointer ${
                sortField === 'load' ? 'bg-[#1C1C1F] text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Sort by Discharge
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/[0.06] bg-[#0D0D0F] text-zinc-500 font-medium">
                <th className="py-2.5 px-4">Station</th>
                <th className="py-2.5 px-4 text-right">Elevation</th>
                <th className="py-2.5 px-4 text-right">Total Load</th>
                <th className="py-2.5 px-4 text-right">Capacity</th>
                <th className="py-2.5 px-4 text-right">Utilization</th>
                <th className="py-2.5 px-4 text-right">Water Depth</th>
                <th className="py-2.5 px-4">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05]">
              {sortedNodes.map((node) => {
                const tel = simulation.nodes[node.id];
                return (
                  <tr key={node.id} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-4">
                      <span className="font-mono font-semibold text-white">{node.code}</span>
                      <span className="mx-1.5 text-zinc-600">/</span>
                      <span className="font-medium text-zinc-300">{node.name}</span>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-zinc-500 tabular-nums">
                      {node.elevationM.toFixed(1)} m
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-zinc-200 tabular-nums">
                      {tel.totalLoadCms.toFixed(1)} m³/s
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-zinc-500 tabular-nums">
                      {tel.effectiveCapacityCms.toFixed(1)} m³/s
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-zinc-200 tabular-nums">
                      {(tel.utilizationRatio * 100).toFixed(0)}%
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold tabular-nums">
                      <span
                        className={
                          tel.waterDepthM >= 0.45
                            ? 'text-rose-400'
                            : tel.waterDepthM >= 0.15
                              ? 'text-amber-400'
                              : 'text-zinc-200'
                        }
                      >
                        {tel.waterDepthM.toFixed(2)} m
                      </span>
                    </td>
                    <td className="py-2.5 px-4 font-mono whitespace-nowrap">
                      <span
                        className={
                          tel.riskLevel === 'critical'
                            ? 'text-rose-400 font-semibold'
                            : tel.riskLevel === 'advisory'
                              ? 'text-amber-400 font-semibold'
                              : 'text-emerald-400'
                        }
                      >
                        {tel.riskLevel === 'critical'
                          ? '✖ Critical'
                          : tel.riskLevel === 'advisory'
                            ? '▲ Advisory'
                            : '● Nominal'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
