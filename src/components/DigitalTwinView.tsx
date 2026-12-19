import React, { useEffect, useState } from 'react';
import {
  Box,
  Clock,
  Navigation,
  Pause,
  Play,
  Power,
  Radar,
  RotateCcw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import { CATCHMENT_NODES, STORM_PRESETS } from '../engine/catchmentData';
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
  baseParams: SimulationParams;
  activeParams: SimulationParams;
  simulation: SimulationResult;
  selectedNodeId: string;
  shelters: EvacuationShelter[];
  stormHour: number | null;
  onChangeStormHour: (hour: number | null) => void;
  onSelectNode: (nodeId: string) => void;
  onUpdateParams: (next: SimulationParams) => void;
  onSaveScenario: (name: string) => Promise<void>;
  onJumpToEvacuation: (nodeId: string) => void;
  onJumpToLogIncident: (nodeId: string) => void;
}

const PUMP_NODES = CATCHMENT_NODES.filter((n) => n.role === 'pump_station');
const GATE_NODES = CATCHMENT_NODES.filter((n) => n.role === 'floodgate');

function formatStatusLabel(level: 'nominal' | 'advisory' | 'critical') {
  if (level === 'critical') return { text: '✖ Critical Overflow', cls: 'text-rose-400' };
  if (level === 'advisory') return { text: '▲ Advisory Watch', cls: 'text-amber-400' };
  return { text: '● Nominal Flow', cls: 'text-emerald-400' };
}

export const DigitalTwinView: React.FC<Props> = ({
  basinLocation,
  onChangeBasinLocation,
  visualMode,
  onChangeVisualMode,
  baseParams,
  activeParams,
  simulation,
  selectedNodeId,
  shelters,
  stormHour,
  onChangeStormHour,
  onSelectNode,
  onUpdateParams,
  onSaveScenario,
  onJumpToEvacuation,
  onJumpToLogIncident,
}) => {
  const [controlTab, setControlTab] = useState<'storm' | 'actuators' | 'station'>('storm');
  const [showParticles, setShowParticles] = useState(true);
  const [showRoads, setShowRoads] = useState(false);
  const [isFlowPlaying, setIsFlowPlaying] = useState(true);
  const [isStormPlaying, setIsStormPlaying] = useState(false);
  const [scenarioName, setScenarioName] = useState('');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isStormPlaying) return;
    const timer = window.setInterval(() => {
      onChangeStormHour(((stormHour ?? -1) + 1) % 24);
    }, 850);
    return () => window.clearInterval(timer);
  }, [isStormPlaying, stormHour, onChangeStormHour]);

  const selectedNode =
    CATCHMENT_NODES.find((n) => n.id === selectedNodeId) ?? CATCHMENT_NODES[8];
  const selectedTel = simulation.nodes[selectedNode.id];
  const statusInfo = formatStatusLabel(selectedTel.riskLevel);

  const activeActuators =
    PUMP_NODES.filter((p) => baseParams.pumpsEnabled[p.id]).length +
    GATE_NODES.filter((g) => baseParams.gatesClosed[g.id]).length;

  const applyPreset = (presetId: string) => {
    const preset = STORM_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setIsStormPlaying(false);
    onChangeStormHour(null);
    onUpdateParams({
      ...baseParams,
      rainfallMmHr: preset.rainfallMmHr,
      tideMeters: preset.tideMeters,
      siltationPct: preset.siltationPct,
    });
  };

  const togglePump = (nodeId: string) => {
    onUpdateParams({
      ...baseParams,
      pumpsEnabled: {
        ...baseParams.pumpsEnabled,
        [nodeId]: !baseParams.pumpsEnabled[nodeId],
      },
    });
  };

  const toggleGate = (nodeId: string) => {
    onUpdateParams({
      ...baseParams,
      gatesClosed: {
        ...baseParams.gatesClosed,
        [nodeId]: !baseParams.gatesClosed[nodeId],
      },
    });
  };

  const handleToggleStormPlayback = () => {
    if (isStormPlaying) {
      setIsStormPlaying(false);
    } else {
      if (stormHour === null) {
        onChangeStormHour(0);
      }
      setIsStormPlaying(true);
    }
  };

  const handleResetPeakMode = () => {
    setIsStormPlaying(false);
    onChangeStormHour(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = scenarioName.trim();
    if (trimmed.length < 2) {
      setSaveFeedback('Enter at least 2 characters.');
      return;
    }
    setIsSaving(true);
    setSaveFeedback(null);
    try {
      await onSaveScenario(trimmed);
      setScenarioName('');
      setSaveFeedback(`Saved "${trimmed}"`);
    } catch {
      setSaveFeedback('Unable to save right now.');
    } finally {
      setIsSaving(false);
    }
  };

  const depthPct = Math.min(100, (selectedTel.waterDepthM / 1.6) * 100);

  return (
    <div className="flex flex-col gap-3.5 lg:h-full lg:overflow-hidden">
      {/* Clean Single-Row Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            Catchment Digital Twin
          </h1>
          <LocationPopover
            basinLocation={basinLocation}
            onChangeLocation={onChangeBasinLocation}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Digital twin visualization mode"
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

          <div className="inline-flex items-center p-0.5 bg-[#141417] rounded-lg border border-white/[0.08] text-xs">
            <button
              type="button"
              onClick={() => setShowParticles((v) => !v)}
              aria-pressed={showParticles}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                showParticles ? 'bg-[#222226] text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Flow
            </button>
            <button
              type="button"
              onClick={() => setShowRoads((v) => !v)}
              aria-pressed={showRoads}
              className={`px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors cursor-pointer ${
                showRoads ? 'bg-[#222226] text-white' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Roads
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsFlowPlaying((v) => !v)}
            aria-label={isFlowPlaying ? 'Pause hydraulic flow animation' : 'Play hydraulic flow animation'}
            className="px-2.5 py-1.5 text-xs font-medium bg-[#141417] text-zinc-200 border border-white/[0.08] rounded-lg hover:border-white/20 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {isFlowPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                Freeze
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                Animate
              </>
            )}
          </button>
        </div>
      </div>

      {/* Clean Asymmetric Workspace: Compact Control Rail + Full-Height Hero Twin */}
      <div className="grid grid-cols-1 xl:grid-cols-[304px_1fr] gap-4 lg:flex-1 lg:min-h-0 lg:overflow-hidden">
        <aside className="bg-[#111113] border border-white/[0.07] rounded-xl overflow-y-auto lg:h-full agos-enter agos-delay-1">
          {/* Sleek 3-Tab Rail Switcher */}
          <div
            role="tablist"
            aria-label="Simulation control groups"
            className="grid grid-cols-3 p-1.5 bg-[#0D0D0F] border-b border-white/[0.06] text-xs"
          >
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === 'storm'}
              onClick={() => setControlTab('storm')}
              className={`py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                controlTab === 'storm'
                  ? 'bg-[#1C1C1F] text-white'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Storm
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === 'actuators'}
              onClick={() => setControlTab('actuators')}
              className={`py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                controlTab === 'actuators'
                  ? 'bg-[#1C1C1F] text-white'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              Pumps ({activeActuators}/5)
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={controlTab === 'station'}
              onClick={() => setControlTab('station')}
              className={`py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                controlTab === 'station'
                  ? 'bg-[#1C1C1F] text-white'
                  : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {selectedNode.code}
            </button>
          </div>

          {controlTab === 'station' ? (
            <div className="p-4 space-y-4">
              <div className="pb-3 border-b border-white/[0.06]">
                <div className="flex items-center justify-between text-[11px] font-mono text-zinc-500">
                  <span>{selectedNode.district} · {selectedNode.elevationM.toFixed(1)}m</span>
                  <span className={`font-semibold ${statusInfo.cls}`}>{statusInfo.text}</span>
                </div>
                <h2 className="mt-1 text-sm font-semibold text-white">{selectedNode.name}</h2>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-[#0B0B0D] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500">Total Load</div>
                  <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                    {selectedTel.totalLoadCms.toFixed(1)} m³/s
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0B0B0D] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500">Manning Cap.</div>
                  <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                    {selectedTel.effectiveCapacityCms.toFixed(1)} m³/s
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0B0B0D] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500">Hydraulic Load</div>
                  <div className="mt-0.5 font-mono font-semibold text-white tabular-nums">
                    {(selectedTel.utilizationRatio * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0B0B0D] border border-white/[0.06]">
                  <div className="text-[10px] text-zinc-500">Street Depth</div>
                  <div
                    className={`mt-0.5 font-mono font-semibold tabular-nums ${
                      selectedTel.waterDepthM >= 0.45
                        ? 'text-rose-400'
                        : selectedTel.waterDepthM >= 0.15
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                    }`}
                  >
                    {selectedTel.waterDepthM.toFixed(2)} m
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-mono text-zinc-500">
                  <span>Ø{selectedNode.drainDiameterM}m · Silt {selectedTel.effectiveSiltationPct}%</span>
                  <span>Shaved {(selectedTel.pumpDivertedCms + selectedTel.gateRetainedCms).toFixed(1)} m³/s</span>
                </div>
                <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      selectedTel.waterDepthM >= 0.45
                        ? 'bg-rose-400'
                        : selectedTel.waterDepthM >= 0.15
                          ? 'bg-amber-400'
                          : 'bg-zinc-300'
                    }`}
                    style={{ width: `${Math.max(4, depthPct)}%` }}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-2 pt-2 border-t border-white/[0.06]">
                {selectedNode.role === 'pump_station' && (
                  <button
                    type="button"
                    onClick={() => togglePump(selectedNode.id)}
                    className="w-full px-3 py-2 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                    {baseParams.pumpsEnabled[selectedNode.id] ? 'Shut Down Pump' : 'Activate Pump'}
                  </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => onJumpToEvacuation(selectedNode.id)}
                    className="px-3 py-2 text-xs font-medium bg-[#1C1C1F] border border-white/[0.08] text-white rounded-lg hover:bg-white hover:text-zinc-950 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
                    Evacuate
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToLogIncident(selectedNode.id)}
                    className="px-3 py-2 text-xs font-medium bg-[#141417] border border-white/[0.08] text-zinc-300 rounded-lg hover:text-white hover:border-white/20 inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                    Log Issue
                  </button>
                </div>
              </div>
            </div>
          ) : controlTab === 'storm' ? (
            <div className="divide-y divide-white/[0.06]">
              {/* Storm Presets */}
              <div className="p-4">
                <div className="text-xs font-medium text-zinc-400 mb-2.5">Scenario Presets</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STORM_PRESETS.map((preset) => {
                    const isActive =
                      baseParams.rainfallMmHr === preset.rainfallMmHr &&
                      baseParams.tideMeters === preset.tideMeters;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => applyPreset(preset.id)}
                        className={`px-2.5 py-2 text-left rounded-lg border text-xs transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-white text-zinc-950 border-white font-semibold'
                            : 'bg-[#151518] border-white/[0.06] text-zinc-300 hover:border-white/20 hover:text-white'
                        }`}
                      >
                        <div className="truncate">{preset.name}</div>
                        <div
                          className={`mt-0.5 text-[10.5px] font-mono tabular-nums ${
                            isActive ? 'text-zinc-700' : 'text-zinc-500'
                          }`}
                        >
                          {preset.rainfallMmHr} mm/hr
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Hydrological Sliders */}
              <div className="p-4 space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-rainfall" className="text-zinc-400">
                      Rainfall Intensity
                    </label>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {activeParams.rainfallMmHr} mm/hr
                    </span>
                  </div>
                  <input
                    id="slider-rainfall"
                    type="range"
                    min={0}
                    max={180}
                    step={1}
                    value={baseParams.rainfallMmHr}
                    onChange={(e) => {
                      setIsStormPlaying(false);
                      onChangeStormHour(null);
                      onUpdateParams({ ...baseParams, rainfallMmHr: Number(e.target.value) });
                    }}
                    className="mt-2 w-full agos-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-tide" className="text-zinc-400">
                      Tailwater Tide
                    </label>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {activeParams.tideMeters.toFixed(1)} m
                    </span>
                  </div>
                  <input
                    id="slider-tide"
                    type="range"
                    min={0}
                    max={3.2}
                    step={0.1}
                    value={baseParams.tideMeters}
                    onChange={(e) => {
                      setIsStormPlaying(false);
                      onChangeStormHour(null);
                      onUpdateParams({ ...baseParams, tideMeters: Number(e.target.value) });
                    }}
                    className="mt-2 w-full agos-slider"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="slider-siltation" className="text-zinc-400">
                      Culvert Siltation
                    </label>
                    <span className="font-mono font-semibold text-white tabular-nums">
                      {baseParams.siltationPct}%
                    </span>
                  </div>
                  <input
                    id="slider-siltation"
                    type="range"
                    min={0}
                    max={65}
                    step={1}
                    value={baseParams.siltationPct}
                    onChange={(e) =>
                      onUpdateParams({ ...baseParams, siltationPct: Number(e.target.value) })
                    }
                    className="mt-2 w-full agos-slider"
                  />
                </div>
              </div>

              {/* Save Benchmark Snapshot */}
              <form onSubmit={handleSave} className="p-4">
                <label htmlFor="scenario-name-input" className="block text-xs text-zinc-400">
                  Save Benchmark
                </label>
                <div className="mt-2 flex gap-1.5">
                  <input
                    id="scenario-name-input"
                    type="text"
                    maxLength={100}
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    placeholder="Scenario name..."
                    className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#09090B] border border-white/[0.08] text-zinc-100 placeholder:text-zinc-600 rounded-lg focus:outline-none focus:border-white/30"
                  />
                  <button
                    type="submit"
                    disabled={isSaving}
                    aria-label="Save current scenario benchmark"
                    className="px-2.5 py-1.5 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" aria-hidden="true" />
                    Save
                  </button>
                </div>
                {saveFeedback && (
                  <p className="mt-2 text-[11px] text-emerald-400">{saveFeedback}</p>
                )}
              </form>
            </div>
          ) : (
            <div className="p-4 space-y-4">
              <div className="space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">Pumping Stations</div>
                {PUMP_NODES.map((pump) => {
                  const enabled = Boolean(baseParams.pumpsEnabled[pump.id]);
                  const tel = simulation.nodes[pump.id];
                  return (
                    <div
                      key={pump.id}
                      className="flex items-center justify-between gap-2 py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectNode(pump.id)}
                        className="text-left min-w-0 cursor-pointer group"
                      >
                        <div className="font-medium text-zinc-200 group-hover:text-white truncate">
                          {pump.code} · {pump.name.replace(' Pumping Station', '').replace(' Pump House', '')}
                        </div>
                        <div className="font-mono text-[10.5px] text-zinc-500 tabular-nums">
                          {tel.pumpDivertedCms.toFixed(1)} / {pump.pumpCapacityCms} m³/s
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => togglePump(pump.id)}
                        aria-label={`Toggle ${pump.name} (${pump.code})`}
                        aria-pressed={enabled}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          enabled
                            ? 'bg-white text-zinc-950 font-semibold'
                            : 'bg-[#1C1C1F] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {enabled ? 'Active' : 'Off'}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-white/[0.06] space-y-2.5">
                <div className="text-xs font-medium text-zinc-400">Detention Weirs</div>
                {GATE_NODES.map((gate) => {
                  const closed = Boolean(baseParams.gatesClosed[gate.id]);
                  const tel = simulation.nodes[gate.id];
                  return (
                    <div
                      key={gate.id}
                      className="flex items-center justify-between gap-2 py-1 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectNode(gate.id)}
                        className="text-left min-w-0 cursor-pointer group"
                      >
                        <div className="font-medium text-zinc-200 group-hover:text-white truncate">
                          {gate.code} · {gate.name}
                        </div>
                        <div className="font-mono text-[10.5px] text-zinc-500 tabular-nums">
                          Retaining {tel.gateRetainedCms.toFixed(1)} m³/s
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleGate(gate.id)}
                        aria-label={`Toggle ${gate.name} (${gate.code})`}
                        aria-pressed={closed}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                          closed
                            ? 'bg-zinc-200 text-zinc-950 font-semibold'
                            : 'bg-[#1C1C1F] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {closed ? 'Detain' : 'Open'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </aside>

        {/* Right Hero Digital Twin Canvas + Clean 24h Scrubber + Airy Station Inspector */}
        <div className="flex flex-col gap-3 min-w-0 lg:h-full lg:min-h-0 lg:overflow-hidden agos-enter agos-delay-2">
          <CatchmentTwinCanvas
            basinLocation={basinLocation}
            visualMode={visualMode}
            simulation={simulation}
            params={activeParams}
            selectedNodeId={selectedNode.id}
            onSelectNode={onSelectNode}
            showFlowParticles={showParticles}
            showRoads={showRoads}
            isPlaying={isFlowPlaying}
            shelters={shelters}
            className="lg:flex-1 lg:min-h-0 aspect-[16/10] lg:aspect-auto"
          />

          {/* Compact 24-Hour Storm Timeline Bar */}
          <div
            className="flex flex-wrap items-center gap-3 px-4 py-3 bg-[#111113] border border-white/[0.07] rounded-xl"
            aria-label="24-hour storm progression timeline"
          >
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleStormPlayback}
                className="px-3 py-1.5 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {isStormPlaying ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    Play 24h Storm
                  </>
                )}
              </button>
              {stormHour !== null && (
                <button
                  type="button"
                  onClick={handleResetPeakMode}
                  aria-label="Reset to peak steady-state mode"
                  className="p-1.5 text-zinc-400 hover:text-white rounded-lg bg-[#18181B] border border-white/[0.08] cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex-1 min-w-[180px] flex items-center gap-3">
              <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" aria-hidden="true" />
              <input
                type="range"
                aria-label="Scrub 24-hour storm hour"
                min={0}
                max={23}
                step={1}
                value={stormHour ?? 10}
                onChange={(e) => {
                  setIsStormPlaying(false);
                  onChangeStormHour(Number(e.target.value));
                }}
                className="flex-1 agos-slider"
              />
              <span
                className="text-xs font-mono text-zinc-300 tabular-nums whitespace-nowrap shrink-0"
                data-testid="storm-timeline-readout"
              >
                {stormHour === null
                  ? 'Peak (T+10h)'
                  : `T+${String(stormHour).padStart(2, '0')}h · ${activeParams.rainfallMmHr} mm/hr`}
              </span>
            </div>
          </div>

          {/* Compact Single-Line Selected Station Bar (Full Details in Left Rail Station Tab) */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#111113] border border-white/[0.07] rounded-xl shrink-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs min-w-0">
              <span className="font-mono font-semibold text-white">{selectedNode.code}</span>
              <span className="text-zinc-300 font-medium truncate">{selectedNode.name}</span>
              <span className="text-zinc-600">·</span>
              <span className={`font-mono font-semibold tabular-nums ${statusInfo.cls}`}>
                {selectedTel.waterDepthM.toFixed(2)}m
              </span>
              <span className="text-zinc-600 hidden sm:inline">·</span>
              <span className="font-mono text-zinc-400 tabular-nums hidden sm:inline">
                {selectedTel.totalLoadCms.toFixed(1)} / {selectedTel.effectiveCapacityCms.toFixed(1)} m³/s
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setControlTab('station')}
                className="px-2.5 py-1 text-[11px] font-medium bg-[#18181C] border border-white/[0.08] text-zinc-300 hover:text-white rounded-md cursor-pointer"
              >
                Inspect
              </button>
              <button
                type="button"
                onClick={() => onJumpToEvacuation(selectedNode.id)}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white text-zinc-950 hover:bg-zinc-200 rounded-md cursor-pointer"
              >
                Evacuate
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
