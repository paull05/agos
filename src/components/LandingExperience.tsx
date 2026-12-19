import React, { useState } from 'react';
import { ArrowRight, Download } from 'lucide-react';
import type { GeoLocationAnchor } from '../engine/geoProjection';
import type { AuthUser, OrgSettings } from '../services/agosApi';
import type { EvacuationShelter, SimulationParams, SimulationResult } from '../types/agos';
import { getPagasaAlert, UI_COPY, type AgosLang } from '../utils/agosI18n';

type TargetTab = 'dashboard' | 'twin' | 'evacuation' | 'operations' | 'analytics' | 'system';

interface Props {
  orgSettings: OrgSettings;
  basinLocation: GeoLocationAnchor;
  params: SimulationParams;
  simulation: SimulationResult;
  shelters: EvacuationShelter[];
  activeIncidentCount: number;
  backendConnected: boolean;
  user: AuthUser | null;
  lang: AgosLang;
  onToggleLang: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  onEnterWorkspace: (tab?: TargetTab) => void;
  onLaunchCrisisDemo: () => void;
  onOpenAuth: () => void;
}

export const LandingExperience: React.FC<Props> = ({
  orgSettings,
  basinLocation,
  params,
  simulation,
  shelters,
  backendConnected,
  user,
  lang,
  onToggleLang,
  canInstallPwa,
  onInstallPwa,
  onEnterWorkspace,
  onLaunchCrisisDemo,
  onOpenAuth,
}) => {
  const [exiting, setExiting] = useState(false);
  const t = UI_COPY[lang];
  const pagasa = getPagasaAlert(params.rainfallMmHr, simulation.summary.maxDepthM, lang);

  const triggerEnter = (fn: () => void) => {
    if (exiting) return;
    setExiting(true);
    window.setTimeout(fn, 180);
  };

  return (
    <div
      className={`h-screen bg-[#09090B] text-zinc-100 relative overflow-hidden flex flex-col transition-opacity duration-200 ${
        exiting ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Balanced Minimal Architectural Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="agos-quiet-glow absolute -top-28 left-1/2 w-[900px] h-[460px] rounded-full blur-[110px]"
          style={{
            background:
              'radial-gradient(circle, rgba(255,255,255,0.13) 0%, rgba(148,163,184,0.07) 42%, transparent 72%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
            maskImage: 'radial-gradient(ellipse 72% 62% at 50% 45%, black 25%, transparent 100%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 72% 62% at 50% 45%, black 25%, transparent 100%)',
          }}
        />
        <div className="absolute inset-x-0 top-20 h-px bg-gradient-to-r from-transparent via-white/[0.12] to-transparent" />
      </div>

      {/* Minimal Top Bar */}
      <header className="relative z-10 w-full max-w-5xl mx-auto px-6 h-20 flex items-center justify-between agos-enter">
        <div className="flex items-center gap-2.5">
          <span className="w-6 h-6 rounded-md bg-white text-zinc-950 inline-flex items-center justify-center shrink-0">
            <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" aria-hidden="true">
              <path d="M2.5 11.5L6.2 4.5L9.5 10L11.5 6.8L13.5 11.5H2.5Z" fill="currentColor" />
            </svg>
          </span>
          <span className="font-display text-sm font-semibold tracking-tight text-white">
            {orgSettings.systemTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {canInstallPwa && (
            <button
              type="button"
              onClick={onInstallPwa}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/[0.1] hover:border-white/[0.22] text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">{t.installApp}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onToggleLang}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-mono text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
            title="Switch language (English / Filipino)"
          >
            {lang === 'en' ? 'EN' : 'FIL'}
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
          >
            {user ? user.displayName : t.signIn}
          </button>
        </div>
      </header>

      {/* Pure Minimalist Centerpiece */}
      <main className="relative z-10 flex-1 w-full max-w-4xl mx-auto px-6 flex flex-col items-center justify-center text-center pb-14">
        <div className="text-xs font-mono uppercase tracking-[0.2em] text-zinc-500 agos-enter">
          {orgSettings.organizationName}
        </div>

        <h1 className="mt-5 font-display text-5xl sm:text-6xl lg:text-7xl font-semibold tracking-tight text-white leading-[1.04] agos-enter agos-delay-1">
          {orgSettings.systemSubtitle}
        </h1>

        <p className="mt-6 text-base sm:text-lg text-zinc-400 max-w-xl leading-relaxed agos-enter agos-delay-2">
          {t.tagline}
        </p>

        <div className="mt-10 flex items-center justify-center gap-3.5 agos-enter agos-delay-3">
          <button
            type="button"
            onClick={() => triggerEnter(() => onEnterWorkspace('dashboard'))}
            className="group inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-sm font-semibold transition-colors cursor-pointer"
          >
            <span>{t.openConsole}</span>
            <ArrowRight
              className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            onClick={() => triggerEnter(onLaunchCrisisDemo)}
            className="px-6 py-3 rounded-lg border border-white/[0.12] hover:border-white/[0.24] text-sm font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
          >
            {t.stormDrill}
          </button>
        </div>
      </main>

      {/* Quiet Single-Line Footer with PAGASA Rainfall Status */}
      <footer className="relative z-10 w-full max-w-5xl mx-auto px-6 py-5 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-zinc-500 agos-enter agos-delay-4">
        <div className="flex items-center gap-2.5">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              backendConnected ? 'bg-emerald-400' : 'bg-zinc-500'
            }`}
          />
          <span>{basinLocation.label}</span>
          <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[10px] ${pagasa.badgeClass}`}>
            <span className={`w-1.5 h-1.5 rounded-full ${pagasa.dotClass}`} />
            {pagasa.code}
          </span>
        </div>
        <div className="flex items-center gap-5 tabular-nums">
          <span>{params.rainfallMmHr} mm/hr</span>
          <span>{simulation.summary.maxDepthM.toFixed(2)}m peak</span>
          <span>{simulation.summary.activePumpCount}/3 pumps</span>
          <span>{shelters.length} shelters</span>
        </div>
      </footer>
    </div>
  );
};
