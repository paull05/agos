import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Search, Trash2, Truck, X } from 'lucide-react';
import { CATCHMENT_NODES } from '../engine/catchmentData';
import { calculateManningCapacity } from '../engine/hydrology';
import type {
  FieldIncident,
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
} from '../types/agos';
import type { NewIncidentInput } from '../services/agosApi';

interface Props {
  incidents: FieldIncident[];
  prefillNodeId: string | null;
  onClearPrefillNode: () => void;
  onCreateIncident: (input: NewIncidentInput) => Promise<void>;
  onDispatchIncident: (id: string, assignedCrew: string, notes: string) => Promise<void>;
  onClearIncident: (id: string, notes: string) => Promise<void>;
  onDeleteIncident: (id: string) => Promise<void>;
}

const NODE_MAP = Object.fromEntries(CATCHMENT_NODES.map((n) => [n.id, n]));

const CATEGORY_LABELS: Record<IncidentCategory, string> = {
  drain_clog: 'Culvert / Grate Clog',
  pump_fault: 'Pump Station Fault',
  road_inundation: 'Roadway Inundation',
  gate_jam: 'Floodgate Obstruction',
};

const CREW_OPTIONS = [
  'Drainage Unit Alpha-1',
  'Drainage Unit Bravo-2',
  'Pump Engineering Crew-3',
  'Rapid Clearing Squad-4',
];

export const FieldOperationsView: React.FC<Props> = ({
  incidents,
  prefillNodeId,
  onClearPrefillNode,
  onCreateIncident,
  onDispatchIncident,
  onClearIncident,
  onDeleteIncident,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | IncidentStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(Boolean(prefillNodeId));

  const [title, setTitle] = useState('');
  const [nodeId, setNodeId] = useState(prefillNodeId || 'N9');
  const [category, setCategory] = useState<IncidentCategory>('drain_clog');
  const [severity, setSeverity] = useState<IncidentSeverity>('high');
  const [clogImpactPct, setClogImpactPct] = useState(25);
  const [assignedCrew, setAssignedCrew] = useState('');
  const [notes, setNotes] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  React.useEffect(() => {
    if (prefillNodeId) {
      setNodeId(prefillNodeId);
      setIsModalOpen(true);
      onClearPrefillNode();
    }
  }, [prefillNodeId, onClearPrefillNode]);

  const previewNode = NODE_MAP[nodeId] ?? CATCHMENT_NODES[8];
  const previewCapacityLossCms = useMemo(() => {
    const clean = calculateManningCapacity(
      previewNode.drainDiameterM,
      previewNode.slope,
      previewNode.manningN,
      0
    );
    const derated = calculateManningCapacity(
      previewNode.drainDiameterM,
      previewNode.slope,
      previewNode.manningN,
      Math.max(0, Math.min(80, clogImpactPct || 0))
    );
    return Math.max(0, clean - derated);
  }, [previewNode, clogImpactPct]);

  const counts = useMemo(() => {
    return {
      all: incidents.length,
      reported: incidents.filter((i) => i.status === 'reported').length,
      dispatched: incidents.filter((i) => i.status === 'dispatched').length,
      cleared: incidents.filter((i) => i.status === 'cleared').length,
      activeImpactSum: incidents
        .filter((i) => i.status !== 'cleared')
        .reduce((acc, i) => acc + i.clogImpactPct, 0),
    };
  }, [incidents]);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (!q) return true;
      const node = NODE_MAP[inc.nodeId];
      return (
        inc.title.toLowerCase().includes(q) ||
        inc.assignedCrew.toLowerCase().includes(q) ||
        inc.notes.toLowerCase().includes(q) ||
        (node && node.name.toLowerCase().includes(q)) ||
        (node && node.code.toLowerCase().includes(q))
      );
    });
  }, [incidents, statusFilter, searchQuery]);

  const openFreshModal = () => {
    setFormErrors({});
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: Record<string, string> = {};
    if (title.trim().length < 3) {
      errors.title = 'Enter a descriptive incident title (at least 3 characters).';
    }
    if (!NODE_MAP[nodeId]) {
      errors.nodeId = 'Select a valid catchment node.';
    }
    if (clogImpactPct < 0 || clogImpactPct > 80 || Number.isNaN(clogImpactPct)) {
      errors.clogImpactPct = 'Clog impact must be between 0% and 80%.';
    }
    if (notes.trim().length < 5) {
      errors.notes = 'Provide brief field assessment notes (at least 5 characters).';
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }

    setIsSubmitting(true);
    setFormErrors({});
    try {
      await onCreateIncident({
        title: title.trim(),
        nodeId,
        category,
        severity,
        clogImpactPct,
        assignedCrew: assignedCrew.trim() || 'Unassigned',
        notes: notes.trim(),
      });
      setTitle('');
      setClogImpactPct(25);
      setAssignedCrew('');
      setNotes('');
      setIsModalOpen(false);
    } catch {
      setFormErrors({ submit: 'Could not save incident. Please try again.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 lg:h-full lg:overflow-hidden">
      {/* Clean Open Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-white">
            Field Operations
          </h1>
        </div>
        <div className="flex items-center gap-5">
          <div className="text-right">
            <div className="text-[11px] text-zinc-500">Hydraulic Penalty</div>
            <div
              className="text-sm font-mono font-semibold text-amber-400 tabular-nums"
              data-testid="active-clog-penalty"
            >
              −{counts.activeImpactSum}% capacity
            </div>
          </div>
          <button
            type="button"
            onClick={openFreshModal}
            className="px-3.5 py-2 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            Log Incident
          </button>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <section className="bg-[#111113] border border-white/[0.07] rounded-xl overflow-hidden lg:flex-1 lg:min-h-0 lg:flex lg:flex-col agos-enter agos-delay-1">
        <div className="p-4 border-b border-white/[0.06] flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter incidents by status"
            className="inline-flex items-center p-1 bg-[#09090B] rounded-lg border border-white/[0.07] text-xs"
          >
            {(['all', 'reported', 'dispatched', 'cleared'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={statusFilter === tab}
                onClick={() => setStatusFilter(tab)}
                className={`px-3 py-1.5 rounded-md font-medium capitalize whitespace-nowrap cursor-pointer transition-colors ${
                  statusFilter === tab
                    ? 'bg-[#1C1C1F] text-white'
                    : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {tab} ({counts[tab]})
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search
              className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search node, title, or crew..."
              aria-label="Search field incidents"
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#09090B] border border-white/[0.1] text-zinc-100 placeholder:text-zinc-600 rounded-lg focus:outline-none focus:border-white/30"
            />
          </div>
        </div>

        {/* Operations Table */}
        {filteredIncidents.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-sm font-medium text-white">No matching field incidents</p>
            <p className="mt-1 text-xs text-zinc-500">
              {incidents.length === 0
                ? 'Log your first drainage blockage or pump maintenance issue to connect field operations to the simulation.'
                : 'Try adjusting your status filter or search query.'}
            </p>
            <div className="mt-4 flex items-center justify-center gap-2">
              {incidents.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSearchQuery('');
                  }}
                  className="px-3 py-1.5 text-xs font-medium border border-white/[0.1] text-zinc-300 rounded-lg hover:border-white/25 hover:text-white cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
              <button
                type="button"
                onClick={openFreshModal}
                className="px-3 py-1.5 text-xs font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 cursor-pointer"
              >
                Log New Incident
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/[0.06] bg-[#0D0D0F] text-zinc-500 font-medium">
                  <th className="py-2.5 px-4">Node &amp; Incident</th>
                  <th className="py-2.5 px-4">Category</th>
                  <th className="py-2.5 px-4">Severity</th>
                  <th className="py-2.5 px-4 text-right">Clog Impact</th>
                  <th className="py-2.5 px-4">Crew &amp; Status</th>
                  <th className="py-2.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {filteredIncidents.map((inc) => {
                  const node = NODE_MAP[inc.nodeId];
                  return (
                    <tr key={inc.id} className="hover:bg-white/[0.03] transition-colors">
                      <td className="py-3.5 px-4 max-w-md">
                        <div className="font-semibold text-white">{inc.title}</div>
                        <div className="mt-0.5 text-[11px] font-mono text-zinc-400">
                          {node ? `${node.code} · ${node.name}` : inc.nodeId}
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500 line-clamp-2">{inc.notes}</p>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-300 whitespace-nowrap">
                        {CATEGORY_LABELS[inc.category]}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono font-semibold">
                        <span
                          className={
                            inc.severity === 'critical'
                              ? 'text-rose-400'
                              : inc.severity === 'high'
                                ? 'text-amber-400'
                                : 'text-zinc-300'
                          }
                        >
                          {inc.severity === 'critical'
                            ? '✖ Critical'
                            : inc.severity === 'high'
                              ? '▲ High'
                              : '● Advisory'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                        {inc.status === 'cleared' ? (
                          <span className="text-emerald-400">0% (Restored)</span>
                        ) : (
                          <span className="text-white font-semibold">−{inc.clogImpactPct}%</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-zinc-100">{inc.assignedCrew}</div>
                        <div
                          className={`mt-0.5 font-mono text-[11px] ${
                            inc.status === 'cleared'
                              ? 'text-emerald-400'
                              : inc.status === 'dispatched'
                                ? 'text-zinc-300'
                                : 'text-amber-400'
                          }`}
                        >
                          {inc.status === 'cleared'
                            ? '● Cleared'
                            : inc.status === 'dispatched'
                              ? '▲ Dispatched'
                              : '▲ Reported'}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {inc.status === 'reported' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onDispatchIncident(
                                  inc.id,
                                  inc.assignedCrew === 'Unassigned'
                                    ? CREW_OPTIONS[0]
                                    : inc.assignedCrew,
                                  inc.notes
                                )
                              }
                              aria-label={`Dispatch crew for ${inc.title}`}
                              className="px-2.5 py-1.5 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 inline-flex items-center gap-1 font-semibold cursor-pointer"
                            >
                              <Truck className="w-3.5 h-3.5" aria-hidden="true" />
                              Dispatch
                            </button>
                          )}
                          {inc.status !== 'cleared' && (
                            <button
                              type="button"
                              onClick={() =>
                                void onClearIncident(
                                  inc.id,
                                  `${inc.notes} [Cleared and trunk capacity restored]`
                                )
                              }
                              aria-label={`Mark ${inc.title} as cleared`}
                              className="px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] border border-white/[0.1] text-emerald-400 hover:bg-emerald-500 hover:text-zinc-950 hover:border-emerald-500 inline-flex items-center gap-1 font-semibold transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Clear
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void onDeleteIncident(inc.id)}
                            aria-label={`Delete ${inc.title}`}
                            className="p-1.5 rounded-lg border border-white/[0.08] text-zinc-500 hover:text-rose-400 hover:border-rose-500/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Log New Incident Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="log-incident-title"
        >
          <div className="bg-[#111113] border border-white/[0.1] rounded-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-white/[0.06] flex items-center justify-between">
              <h2 id="log-incident-title" className="text-base font-semibold text-white">
                Log Field Hydrological Incident
              </h2>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                aria-label="Close incident modal"
                className="p-1 text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="p-5 space-y-4 text-xs">
              <div>
                <label htmlFor="inc-title" className="block font-medium text-zinc-400">
                  Incident Title
                </label>
                <input
                  id="inc-title"
                  type="text"
                  maxLength={120}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Tumana Culvert Debris Blockage"
                  className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white placeholder:text-zinc-600 rounded-lg focus:outline-none focus:border-white/30"
                />
                {formErrors.title && (
                  <p className="mt-1 text-rose-400 font-medium">{formErrors.title}</p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inc-node" className="block font-medium text-zinc-400">
                    Affected Catchment Node
                  </label>
                  <select
                    id="inc-node"
                    value={nodeId}
                    onChange={(e) => setNodeId(e.target.value)}
                    className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white rounded-lg focus:outline-none focus:border-white/30"
                  >
                    {CATCHMENT_NODES.map((n) => (
                      <option key={n.id} value={n.id} className="bg-[#141417]">
                        {n.code} — {n.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="inc-category" className="block font-medium text-zinc-400">
                    Incident Category
                  </label>
                  <select
                    id="inc-category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as IncidentCategory)}
                    className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white rounded-lg focus:outline-none focus:border-white/30"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k} className="bg-[#141417]">
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="inc-severity" className="block font-medium text-zinc-400">
                    Severity Level
                  </label>
                  <select
                    id="inc-severity"
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as IncidentSeverity)}
                    className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white rounded-lg focus:outline-none focus:border-white/30"
                  >
                    <option value="advisory" className="bg-[#141417]">Advisory</option>
                    <option value="high" className="bg-[#141417]">High</option>
                    <option value="critical" className="bg-[#141417]">Critical</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="inc-clog" className="block font-medium text-zinc-400">
                    Culvert Capacity Loss (%)
                  </label>
                  <input
                    id="inc-clog"
                    type="number"
                    min={0}
                    max={80}
                    value={clogImpactPct}
                    onChange={(e) => setClogImpactPct(Number(e.target.value))}
                    className="mt-1 w-full px-3 py-2 font-mono bg-[#09090B] border border-white/[0.1] text-white rounded-lg focus:outline-none focus:border-white/30"
                  />
                  {formErrors.clogImpactPct && (
                    <p className="mt-1 text-rose-400 font-medium">{formErrors.clogImpactPct}</p>
                  )}
                </div>
              </div>

              {/* Live Manning Hydraulic Impact Preview */}
              <div className="px-3 py-2.5 bg-[#09090B] border border-white/[0.07] rounded-lg flex items-center justify-between text-[11px] font-mono">
                <span className="text-zinc-500">
                  Projected Manning Loss at {previewNode.code}
                </span>
                <span className="text-amber-400 font-semibold tabular-nums">
                  −{previewCapacityLossCms.toFixed(1)} m³/s conveyance
                </span>
              </div>

              <div>
                <label htmlFor="inc-crew" className="block font-medium text-zinc-400">
                  Assigned Crew (Optional)
                </label>
                <input
                  id="inc-crew"
                  type="text"
                  maxLength={80}
                  value={assignedCrew}
                  onChange={(e) => setAssignedCrew(e.target.value)}
                  placeholder="Leave blank if unassigned"
                  className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white placeholder:text-zinc-600 rounded-lg focus:outline-none focus:border-white/30"
                />
              </div>

              <div>
                <label htmlFor="inc-notes" className="block font-medium text-zinc-400">
                  Field Assessment Notes
                </label>
                <textarea
                  id="inc-notes"
                  rows={3}
                  maxLength={500}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe observed blockage, water depth, or equipment status..."
                  className="mt-1 w-full px-3 py-2 bg-[#09090B] border border-white/[0.1] text-white placeholder:text-zinc-600 rounded-lg focus:outline-none focus:border-white/30"
                />
                {formErrors.notes && (
                  <p className="mt-1 text-rose-400 font-medium">{formErrors.notes}</p>
                )}
              </div>

              {formErrors.submit && (
                <p className="text-rose-400 font-medium">{formErrors.submit}</p>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 font-medium border border-white/[0.1] text-zinc-300 rounded-lg hover:border-white/25 hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 font-semibold bg-white text-zinc-950 rounded-lg hover:bg-zinc-200 disabled:opacity-50 cursor-pointer"
                >
                  {isSubmitting ? 'Saving...' : 'Submit Incident'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
