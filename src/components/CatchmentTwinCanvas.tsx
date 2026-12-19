import React, { useEffect, useRef, useState } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import {
  CATCHMENT_NODES,
  HYDRAULIC_CONDUITS,
  ROAD_CORRIDORS,
} from '../engine/catchmentData';
import {
  DEFAULT_BASIN_LOCATION,
  formatLatLngLabel,
  type GeoLocationAnchor,
} from '../engine/geoProjection';
import type {
  EvacuationRouteOption,
  EvacuationShelter,
  SimulationParams,
  SimulationResult,
} from '../types/agos';

export type StylizedTwinMode = 'isometric' | 'radar';

interface Props {
  basinLocation?: GeoLocationAnchor;
  visualMode?: StylizedTwinMode;
  simulation: SimulationResult;
  params: SimulationParams;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
  showFlowParticles: boolean;
  showRoads: boolean;
  isPlaying: boolean;
  shelters: EvacuationShelter[];
  highlightedRoute?: EvacuationRouteOption | null;
  originNodeId?: string;
  className?: string;
}

const LOGICAL_W = 1000;
const LOGICAL_H = 600;
const NODE_BY_ID = Object.fromEntries(CATCHMENT_NODES.map((n) => [n.id, n]));

const RISK_COLORS = {
  nominal: '#e4e4e7',
  advisory: '#f59e0b',
  critical: '#f43f5e',
};

interface ScreenPt {
  x: number;
  y: number;
}

/**
 * Projects a logical basin point (x: 0..1000, y: 0..600) + elevationM into either:
 * - 'isometric': A clean architectural 2.5D relief slab tilted cleanly in obsidian space
 * - 'radar': Precision top-down monochrome hydrological schematic
 */
function projectPoint(
  lx: number,
  ly: number,
  elevationM: number,
  mode: StylizedTwinMode
): ScreenPt {
  if (mode === 'radar') {
    return {
      x: lx,
      y: ly * (LOGICAL_H / 620),
    };
  }

  // Normalized coordinates [-1, 1] around basin center
  const nx = (lx - 500) / 460;
  const ny = (ly - 310) / 285;

  // Architectural diamond isometric projection widened for bold widescreen presence
  const isoX = 500 + nx * 392 - ny * 118;
  const isoY = 322 + ny * 184 + nx * 58 - Math.max(0, elevationM - 6) * 1.55;

  return { x: isoX, y: isoY };
}

/**
 * Generates deterministic minimalist architectural wireframe blocks around urban nodes
 * (seeded slightly by basinLocation so relocating subtly shifts the city footprint).
 */
function buildUrbanBlocks(seedOffset: number) {
  const blocks: Array<{
    lx: number;
    ly: number;
    w: number;
    d: number;
    h: number;
    elev: number;
  }> = [];

  for (let i = 0; i < CATCHMENT_NODES.length; i++) {
    const node = CATCHMENT_NODES[i];
    const clusterCount = node.runoffCoeff >= 0.8 ? 4 : 2;
    for (let k = 0; k < clusterCount; k++) {
      const angle = (i * 1.9 + k * 1.65 + seedOffset * 0.7) % (Math.PI * 2);
      const dist = 34 + ((i * 13 + k * 19) % 24);
      const lx = Math.max(70, Math.min(930, node.x + Math.cos(angle) * dist));
      const ly = Math.max(70, Math.min(540, node.y + Math.sin(angle) * dist));
      const w = 13 + ((i + k * 5) % 10);
      const d = 11 + ((i * 3 + k * 7) % 9);
      const h = 8 + Math.round(node.runoffCoeff * 18) + ((i * 7 + k * 11) % 14);
      blocks.push({ lx, ly, w, d, h, elev: node.elevationM });
    }
  }
  // Painter's sort back-to-front by projected Y
  return blocks.sort((a, b) => a.ly - b.ly);
}

/**
 * Draws a sleek obsidian architectural prism with crisp monochrome wireframe edges.
 */
function drawIsometricPrism(
  ctx: CanvasRenderingContext2D,
  lx: number,
  ly: number,
  w: number,
  d: number,
  heightPx: number,
  elev: number
) {
  const hw = w / 2;
  const hd = d / 2;
  const b0 = projectPoint(lx - hw, ly - hd, elev, 'isometric');
  const b1 = projectPoint(lx + hw, ly - hd, elev, 'isometric');
  const b2 = projectPoint(lx + hw, ly + hd, elev, 'isometric');
  const b3 = projectPoint(lx - hw, ly + hd, elev, 'isometric');

  const t0 = { x: b0.x, y: b0.y - heightPx };
  const t1 = { x: b1.x, y: b1.y - heightPx };
  const t2 = { x: b2.x, y: b2.y - heightPx };
  const t3 = { x: b3.x, y: b3.y - heightPx };

  // Left visible face
  ctx.beginPath();
  ctx.moveTo(b3.x, b3.y);
  ctx.lineTo(b2.x, b2.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.lineTo(t3.x, t3.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(24, 24, 28, 0.72)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // Right visible face
  ctx.beginPath();
  ctx.moveTo(b2.x, b2.y);
  ctx.lineTo(b1.x, b1.y);
  ctx.lineTo(t1.x, t1.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(15, 15, 18, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.stroke();

  // Top roof face
  ctx.beginPath();
  ctx.moveTo(t0.x, t0.y);
  ctx.lineTo(t1.x, t1.y);
  ctx.lineTo(t2.x, t2.y);
  ctx.lineTo(t3.x, t3.y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(36, 36, 42, 0.65)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.13)';
  ctx.stroke();
}

/**
 * Draws a sleek glowing 3D water-depth column rising above flooded stations in isometric view.
 */
function drawWaterDepthPillar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  depthM: number,
  riskLevel: 'nominal' | 'advisory' | 'critical',
  phase: number,
  animate: boolean
) {
  if (depthM < 0.12) return;
  const maxH = Math.min(56, 14 + depthM * 38);
  const pulse = animate ? Math.sin(phase * 2.6 + cx * 0.02) * 1.8 : 0;
  const h = maxH + pulse;
  const rx = 9;
  const ry = 4;

  const isCrit = riskLevel === 'critical';
  const fillTop = isCrit ? 'rgba(244, 63, 94, 0.58)' : 'rgba(245, 158, 11, 0.45)';
  const fillBot = isCrit ? 'rgba(244, 63, 94, 0.08)' : 'rgba(245, 158, 11, 0.06)';
  const stroke = isCrit ? 'rgba(251, 113, 133, 0.85)' : 'rgba(251, 191, 36, 0.72)';

  const colGrad = ctx.createLinearGradient(cx, cy - h, cx, cy);
  colGrad.addColorStop(0, fillTop);
  colGrad.addColorStop(1, fillBot);

  // Cylinder body
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx - rx, cy - h);
  ctx.ellipse(cx, cy - h, rx, ry, 0, Math.PI, 0, false);
  ctx.lineTo(cx + rx, cy);
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI, false);
  ctx.closePath();
  ctx.fillStyle = colGrad;
  ctx.fill();

  // Crisp glowing top cap
  ctx.beginPath();
  ctx.ellipse(cx, cy - h, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = isCrit ? 'rgba(253, 164, 175, 0.72)' : 'rgba(253, 224, 71, 0.6)';
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Subtle vertical edge lines
  ctx.beginPath();
  ctx.moveTo(cx - rx, cy);
  ctx.lineTo(cx - rx, cy - h);
  ctx.moveTo(cx + rx, cy);
  ctx.lineTo(cx + rx, cy - h);
  ctx.strokeStyle = isCrit ? 'rgba(251, 113, 133, 0.4)' : 'rgba(251, 191, 36, 0.32)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
}

export const CatchmentTwinCanvas: React.FC<Props> = ({
  basinLocation = DEFAULT_BASIN_LOCATION,
  visualMode = 'isometric',
  simulation,
  params,
  selectedNodeId,
  onSelectNode,
  showFlowParticles,
  showRoads,
  isPlaying,
  shelters,
  highlightedRoute,
  originNodeId,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const clampPan = (nx: number, ny: number, nextZoom: number) => {
    const maxOffset = Math.max(0, (nextZoom - 1) * 280);
    return {
      x: Math.max(-maxOffset, Math.min(maxOffset, nx)),
      y: Math.max(-maxOffset * 0.7, Math.min(maxOffset * 0.7, ny)),
    };
  };

  const applyZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.max(0.85, Math.min(2.5, Number((prev + delta).toFixed(2))));
      setPan((p) => clampPan(p.x, p.y, next));
      return next;
    });
  };

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handleWheel: React.WheelEventHandler<HTMLDivElement> = (e) => {
    if (!e.ctrlKey && !e.metaKey && zoom === 1 && e.deltaY > 0) return;
    e.preventDefault();
    applyZoom(e.deltaY < 0 ? 0.18 : -0.18);
  };

  const handlePointerDown: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (zoom <= 1) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove: React.PointerEventHandler<HTMLDivElement> = (e) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPan(clampPan(dragRef.current.origX + dx, dragRef.current.origY + dy, zoom));
  };

  const handlePointerUp: React.PointerEventHandler<HTMLDivElement> = () => {
    dragRef.current.active = false;
  };

  const propsRef = useRef({
    basinLocation,
    visualMode,
    simulation,
    params,
    selectedNodeId,
    hoveredNodeId,
    showFlowParticles,
    showRoads,
    isPlaying,
    shelters,
    highlightedRoute,
    originNodeId,
  });

  propsRef.current = {
    basinLocation,
    visualMode,
    simulation,
    params,
    selectedNodeId,
    hoveredNodeId,
    showFlowParticles,
    showRoads,
    isPlaying,
    shelters,
    highlightedRoute,
    originNodeId,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();
    let lastRender = 0;
    const cachedSeedOffset =
      Math.abs(Math.round((basinLocation.lat + basinLocation.lng) * 100)) % 17;
    const cachedBlocks = buildUrbanBlocks(cachedSeedOffset);

    const drawFrame = (now: number) => {
      const state = propsRef.current;
      const shouldAnimate = state.isPlaying && !prefersReducedMotion;
      if (lastRender !== 0 && now - lastRender < 50) {
        if (shouldAnimate) {
          rafId = requestAnimationFrame(drawFrame);
        }
        return;
      }
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      lastRender = now;

      if (shouldAnimate) {
        phase += dt;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const targetW = LOGICAL_W * dpr;
      const targetH = LOGICAL_H * dpr;
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      const mode = state.visualMode;

      // 1. Deep Carbon-Noir matte stage background with quiet studio spotlight
      const bgGrad = ctx.createRadialGradient(
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.48,
        30,
        LOGICAL_W * 0.5,
        LOGICAL_H * 0.5,
        LOGICAL_W * 0.62
      );
      bgGrad.addColorStop(0, '#131317');
      bgGrad.addColorStop(0.55, '#0a0a0c');
      bgGrad.addColorStop(1, '#060608');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 2. Stylized Stage Base (Isometric Relief Slab vs Top-Down Radar Grid)
      if (mode === 'isometric') {
        // Outer floating architectural slab corners
        const c0 = projectPoint(40, 35, 6, 'isometric');
        const c1 = projectPoint(960, 35, 6, 'isometric');
        const c2 = projectPoint(960, 585, 6, 'isometric');
        const c3 = projectPoint(40, 585, 6, 'isometric');
        const slabThickness = 18;

        // Slab front-left thickness face
        ctx.beginPath();
        ctx.moveTo(c3.x, c3.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c2.x, c2.y + slabThickness);
        ctx.lineTo(c3.x, c3.y + slabThickness);
        ctx.closePath();
        ctx.fillStyle = '#0c0c0f';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.08)';
        ctx.lineWidth = 1;
        ctx.stroke();

        // Slab front-right thickness face
        ctx.beginPath();
        ctx.moveTo(c2.x, c2.y);
        ctx.lineTo(c1.x, c1.y);
        ctx.lineTo(c1.x, c1.y + slabThickness);
        ctx.lineTo(c2.x, c2.y + slabThickness);
        ctx.closePath();
        ctx.fillStyle = '#09090b';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.06)';
        ctx.stroke();

        // Main terrain deck surface
        ctx.beginPath();
        ctx.moveTo(c0.x, c0.y);
        ctx.lineTo(c1.x, c1.y);
        ctx.lineTo(c2.x, c2.y);
        ctx.lineTo(c3.x, c3.y);
        ctx.closePath();
        const deckGrad = ctx.createLinearGradient(c0.x, c0.y, c2.x, c2.y);
        deckGrad.addColorStop(0, '#16161b');
        deckGrad.addColorStop(0.55, '#101013');
        deckGrad.addColorStop(1, '#0b0b0e');
        ctx.fillStyle = deckGrad;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Fine architectural coordinate grid on the slab
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
        ctx.lineWidth = 0.85;
        for (let gx = 120; gx <= 880; gx += 76) {
          const pA = projectPoint(gx, 35, 6, 'isometric');
          const pB = projectPoint(gx, 585, 6, 'isometric');
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }
        for (let gy = 90; gy <= 530; gy += 62) {
          const pA = projectPoint(40, gy, 6, 'isometric');
          const pB = projectPoint(960, gy, 6, 'isometric');
          ctx.beginPath();
          ctx.moveTo(pA.x, pA.y);
          ctx.lineTo(pB.x, pB.y);
          ctx.stroke();
        }

        // Stepped Topographic Relief Contour Ribbons (Elevated laser-cut feel)
        const terraces = [
          { yMax: 175, elev: 36, alpha: 0.14, label: '40m' },
          { yMax: 290, elev: 24, alpha: 0.10, label: '25m' },
          { yMax: 425, elev: 14, alpha: 0.08, label: '15m' },
        ];
        ctx.font = '500 9.5px "JetBrains Mono", monospace';
        for (const t of terraces) {
          ctx.beginPath();
          for (let lx = 55; lx <= 945; lx += 30) {
            const waveY = t.yMax + Math.sin((lx / 1000) * Math.PI * 2.4) * 18;
            const pt = projectPoint(lx, waveY, t.elev, 'isometric');
            if (lx === 55) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          }
          ctx.strokeStyle = `rgba(255, 255, 255, ${t.alpha})`;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 5]);
          ctx.stroke();
          ctx.setLineDash([]);

          const lblPt = projectPoint(58, t.yMax, t.elev, 'isometric');
          ctx.fillStyle = 'rgba(161, 161, 170, 0.55)';
          ctx.fillText(t.label, lblPt.x - 24, lblPt.y + 3);
        }

        // Subtle animated scanning beam sweeping across the isometric deck
        if (shouldAnimate) {
          const scanY = 45 + ((phase * 58) % 530);
          const sA = projectPoint(42, scanY, 6, 'isometric');
          const sB = projectPoint(958, scanY, 6, 'isometric');
          ctx.beginPath();
          ctx.moveTo(sA.x, sA.y);
          ctx.lineTo(sB.x, sB.y);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Minimalist wireframe architectural city blocks (pre-computed per basin)
        for (const b of cachedBlocks) {
          drawIsometricPrism(ctx, b.lx, b.ly, b.w, b.d, b.h, b.elev);
        }
      } else {
        // TOP-DOWN DOPPLER RADAR MODE (Ultra-clean, crisp precision grid)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
        ctx.lineWidth = 1;
        for (let gx = 100; gx < LOGICAL_W; gx += 100) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, LOGICAL_H);
          ctx.stroke();
        }
        for (let gy = 100; gy < LOGICAL_H; gy += 100) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(LOGICAL_W, gy);
          ctx.stroke();
        }

        const cx = LOGICAL_W * 0.5;
        const cy = LOGICAL_H * 0.5;
        for (const r of [105, 210, 325, 440]) {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 1;
          ctx.stroke();
        }

        if (shouldAnimate) {
          const sweepAngle = (phase * 0.65) % (Math.PI * 2);
          const sweepArc = 0.48;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.arc(0, 0, 520, sweepAngle - sweepArc, sweepAngle);
          ctx.closePath();
          const sweepGrad = ctx.createRadialGradient(0, 0, 12, 0, 0, 500);
          sweepGrad.addColorStop(0, 'rgba(255, 255, 255, 0.07)');
          sweepGrad.addColorStop(1, 'rgba(255, 255, 255, 0.005)');
          ctx.fillStyle = sweepGrad;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(sweepAngle) * 520, Math.sin(sweepAngle) * 520);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
      }

      // Pre-compute projected station screen positions
      const projectedNodes: Record<string, ScreenPt> = {};
      for (const node of CATCHMENT_NODES) {
        projectedNodes[node.id] = projectPoint(node.x, node.y, node.elevationM, mode);
      }

      // 3. Soft Flood Inundation Ripples on the terrain plane
      for (const node of CATCHMENT_NODES) {
        const tel = state.simulation.nodes[node.id];
        const pt = projectedNodes[node.id];
        if (!tel || !pt || tel.waterDepthM < 0.12) continue;

        const baseR = 26 + Math.min(62, tel.waterDepthM * 44);
        const ryFactor = mode === 'isometric' ? 0.5 : 1;

        ctx.save();
        ctx.translate(pt.x, pt.y);
        ctx.scale(1, ryFactor);
        const radGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, baseR);
        if (tel.riskLevel === 'critical') {
          radGrad.addColorStop(0, 'rgba(244, 63, 94, 0.42)');
          radGrad.addColorStop(0.55, 'rgba(244, 63, 94, 0.14)');
          radGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
        } else {
          radGrad.addColorStop(0, 'rgba(245, 158, 11, 0.30)');
          radGrad.addColorStop(0.6, 'rgba(245, 158, 11, 0.09)');
          radGrad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        }
        ctx.fillStyle = radGrad;
        ctx.beginPath();
        ctx.arc(0, 0, baseR, 0, Math.PI * 2);
        ctx.fill();

        // Concentric sonar pulse rings for critical nodes
        if (tel.riskLevel === 'critical' && shouldAnimate) {
          for (const offset of [0, 0.5]) {
            const prog = (phase * 0.5 + offset + (node.x % 7) * 0.12) % 1;
            const ringR = 14 + prog * (baseR * 1.15);
            ctx.beginPath();
            ctx.arc(0, 0, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(251, 113, 133, ${(1 - prog) * 0.52})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      // 4. Road Corridors & Highlighted Dijkstra Safe Evacuation Corridor
      const routeRoadSet = new Set(state.highlightedRoute?.roadIds ?? []);
      if (state.showRoads || routeRoadSet.size > 0) {
        for (const road of ROAD_CORRIDORS) {
          const from = projectedNodes[road.from];
          const to = projectedNodes[road.to];
          const rTel = state.simulation.roads[road.id];
          if (!from || !to || !rTel) continue;

          const isOnRoute = routeRoadSet.has(road.id);
          if (!state.showRoads && !isOnRoute) continue;

          ctx.beginPath();
          ctx.moveTo(from.x, from.y);
          ctx.lineTo(to.x, to.y);

          if (isOnRoute) {
            const routeColor =
              state.highlightedRoute?.safetyStatus === 'caution' ? '#fbbf24' : '#34d399';
            // Soft outer glow
            ctx.strokeStyle =
              state.highlightedRoute?.safetyStatus === 'caution'
                ? 'rgba(251, 191, 36, 0.28)'
                : 'rgba(52, 211, 153, 0.28)';
            ctx.lineWidth = 10;
            ctx.lineCap = 'round';
            ctx.stroke();

            // Core route corridor
            ctx.beginPath();
            ctx.moveTo(from.x, from.y);
            ctx.lineTo(to.x, to.y);
            ctx.strokeStyle = routeColor;
            ctx.lineWidth = 3.6;
            ctx.stroke();

            // Moving directional beacon dots
            if (shouldAnimate) {
              const dist = Math.hypot(to.x - from.x, to.y - from.y);
              const count = Math.max(2, Math.floor(dist / 36));
              for (let i = 0; i < count; i++) {
                const t = (((phase * 0.52 + i / count) % 1) + 1) % 1;
                const px = from.x + (to.x - from.x) * t;
                const py = from.y + (to.y - from.y) * t;
                ctx.fillStyle = '#ffffff';
                ctx.beginPath();
                ctx.arc(px, py, 2.2, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          } else {
            if (rTel.passability === 'blocked') {
              ctx.strokeStyle = 'rgba(244, 63, 94, 0.5)';
              ctx.lineWidth = 1.4;
              ctx.setLineDash([4, 4]);
            } else if (rTel.passability === 'caution') {
              ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
              ctx.lineWidth = 1.2;
              ctx.setLineDash([5, 4]);
            } else {
              ctx.strokeStyle = 'rgba(161, 161, 170, 0.18)';
              ctx.lineWidth = 1;
              ctx.setLineDash([]);
            }
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }

      // 5. Hydraulic Conduits (River Trunks & Storm Culverts with Silky Flow Pulses)
      for (const conduit of HYDRAULIC_CONDUITS) {
        const from = projectedNodes[conduit.from];
        const to = projectedNodes[conduit.to];
        const cTel = state.simulation.conduits[conduit.id];
        if (!from || !to || !cTel) continue;

        const color = RISK_COLORS[cTel.riskLevel];
        const isRiver = conduit.kind === 'river';
        const lineW = (isRiver ? 3.2 : 1.6) + Math.min(2.2, cTel.utilizationRatio * 1.2);

        // Ambient channel halo
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle =
          cTel.riskLevel === 'critical'
            ? 'rgba(244, 63, 94, 0.30)'
            : cTel.riskLevel === 'advisory'
              ? 'rgba(245, 158, 11, 0.24)'
              : 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = lineW + 4.5;
        ctx.lineCap = 'round';
        ctx.stroke();

        // Crisp conduit core
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = color;
        ctx.lineWidth = lineW * 0.65;
        ctx.stroke();

        // Luminous velocity streamlines
        if (state.showFlowParticles && cTel.flowCms > 0.5) {
          const dist = Math.hypot(to.x - from.x, to.y - from.y);
          if (dist > 1) {
            const dx = (to.x - from.x) / dist;
            const dy = (to.y - from.y) / dist;
            const count = Math.min(6, Math.max(2, Math.round(dist / 42)));
            const speed = 0.22 + Math.min(0.85, cTel.velocityMs * 0.22);
            for (let i = 0; i < count; i++) {
              const t = (((phase * speed + i / count) % 1) + 1) % 1;
              const px = from.x + (to.x - from.x) * t;
              const py = from.y + (to.y - from.y) * t;
              const tail = isRiver ? 11 : 7;
              ctx.beginPath();
              ctx.moveTo(px - dx * tail, py - dy * tail);
              ctx.lineTo(px, py);
              ctx.strokeStyle =
                cTel.riskLevel === 'critical'
                  ? 'rgba(255, 228, 230, 0.95)'
                  : 'rgba(255, 255, 255, 0.9)';
              ctx.lineWidth = isRiver ? 2.2 : 1.5;
              ctx.stroke();
            }
          }
        }
      }

      // 6. Stations (Back-to-front painter's order in isometric mode)
      const shelterNodeMap = new Map(state.shelters.map((s) => [s.nodeId, s]));
      const orderedNodes = [...CATCHMENT_NODES].sort(
        (a, b) => projectedNodes[a.id].y - projectedNodes[b.id].y
      );

      for (const node of orderedNodes) {
        const tel = state.simulation.nodes[node.id];
        const pt = projectedNodes[node.id];
        if (!tel || !pt) continue;

        const isSelected = state.selectedNodeId === node.id;
        const isHovered = state.hoveredNodeId === node.id;
        const isOrigin = state.originNodeId === node.id;
        const strokeColor = RISK_COLORS[tel.riskLevel];
        const radius = node.role === 'pump_station' || node.role === 'outfall' ? 12.5 : 9.5;

        // Rising 3D holographic water depth column in Isometric mode
        if (mode === 'isometric' && tel.waterDepthM >= 0.12) {
          drawWaterDepthPillar(ctx, pt.x, pt.y, tel.waterDepthM, tel.riskLevel, phase, shouldAnimate);
        }

        // Selection / Origin precision halo
        if (isSelected || isOrigin || isHovered) {
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, radius + 6.5, 0, Math.PI * 2);
          ctx.strokeStyle = isOrigin
            ? '#34d399'
            : isSelected
              ? '#ffffff'
              : 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = isSelected || isOrigin ? 1.8 : 1.1;
          ctx.stroke();
        }

        // Crisp obsidian node body
        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = strokeColor;
        ctx.stroke();

        // Station glyph
        if (node.role === 'pump_station') {
          const pumpOn = Boolean(state.params.pumpsEnabled[node.id]);
          ctx.save();
          ctx.translate(pt.x, pt.y);
          if (pumpOn && shouldAnimate) {
            ctx.rotate(phase * 4.5);
          }
          ctx.strokeStyle = pumpOn ? '#ffffff' : '#52525b';
          ctx.lineWidth = 1.9;
          for (let b = 0; b < 3; b++) {
            const ang = (b * Math.PI * 2) / 3;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(ang) * 6.5, Math.sin(ang) * 6.5);
            ctx.stroke();
          }
          ctx.restore();
        } else if (node.role === 'floodgate') {
          const gateClosed = Boolean(state.params.gatesClosed[node.id]);
          ctx.strokeStyle = gateClosed ? '#ffffff' : '#71717a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(pt.x - 5, pt.y - (gateClosed ? 0 : 3.5));
          ctx.lineTo(pt.x + 5, pt.y - (gateClosed ? 0 : 3.5));
          ctx.moveTo(pt.x - 5, pt.y + 3.5);
          ctx.lineTo(pt.x + 5, pt.y + 3.5);
          ctx.stroke();
        } else {
          ctx.fillStyle = strokeColor;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }

        // Minimalist shelter diamond marker
        const shelter = shelterNodeMap.get(node.id);
        if (shelter) {
          const bx = pt.x + radius + 4;
          const by = pt.y - radius - 2;
          ctx.fillStyle = shelter.status === 'full' ? '#f59e0b' : '#34d399';
          ctx.beginPath();
          ctx.arc(bx, by, 4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Minimalist uncluttered label (only show depth when active or selected)
        ctx.font = isSelected
          ? '600 10.5px "JetBrains Mono", monospace'
          : '500 9.5px "JetBrains Mono", monospace';
        const showDepth = tel.waterDepthM >= 0.12 || isSelected || isHovered;
        const label = showDepth ? `${node.code} ${tel.waterDepthM.toFixed(2)}m` : node.code;
        const tw = ctx.measureText(label).width;
        const lx = Math.min(LOGICAL_W - tw - 12, Math.max(10, pt.x - tw / 2));
        const ly = pt.y + radius + 14;

        ctx.fillStyle = isSelected ? 'rgba(255, 255, 255, 0.96)' : 'rgba(9, 9, 11, 0.84)';
        ctx.beginPath();
        ctx.roundRect(lx - 5, ly - 10.5, tw + 10, 14, 4);
        ctx.fill();

        ctx.fillStyle = isSelected
          ? '#09090b'
          : tel.riskLevel === 'critical'
            ? '#fda4af'
            : tel.riskLevel === 'advisory'
              ? '#fcd34d'
              : '#d4d4d8';
        ctx.fillText(label, lx, ly);
      }

      // 7. Whisper-subtle diagonal atmospheric rain streaks when storming
      if (state.params.rainfallMmHr >= 20 && shouldAnimate) {
        const dropCount = Math.min(48, Math.round(state.params.rainfallMmHr * 0.35));
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.10)';
        ctx.lineWidth = 0.85;
        for (let i = 0; i < dropCount; i++) {
          const sx = (i * 211.7) % LOGICAL_W;
          const sy = ((i * 149.3 + phase * (210 + (i % 4) * 35)) % (LOGICAL_H + 30)) - 15;
          const len = 10 + Math.min(14, state.params.rainfallMmHr * 0.08);
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx - len * 0.22, sy + len);
          ctx.stroke();
        }
      }

      ctx.restore();

      if (shouldAnimate) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    rafId = requestAnimationFrame(drawFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    basinLocation,
    visualMode,
    simulation,
    params,
    selectedNodeId,
    hoveredNodeId,
    showFlowParticles,
    showRoads,
    isPlaying,
    shelters,
    highlightedRoute,
    originNodeId,
  ]);

  return (
    <div
      className={`relative w-full min-h-[280px] bg-[#060709] rounded-xl overflow-hidden border border-white/[0.09] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] select-none ${
        zoom > 1 ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className || 'aspect-[16/10]'}`}
      onMouseLeave={() => {
        setHoveredNodeId(null);
        dragRef.current.active = false;
      }}
      onWheel={handleWheel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      data-testid="catchment-twin-stage"
    >
      {/* Zoomable & Pannable Camera Viewport (Canvas + Hit Targets Stay 100% Aligned) */}
      <div
        className="relative w-full h-full transition-transform duration-150 ease-out"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: 'center center',
        }}
      >
        <canvas
          ref={canvasRef}
          className="w-full h-full block"
          aria-label="Interactive stylized architectural hydrological digital twin"
        />

        {/* Accessible hit-target buttons aligned seamlessly to isometric or radar coordinates */}
        <div className="absolute inset-0 pointer-events-none">
          {CATCHMENT_NODES.map((node) => {
            const tel = simulation.nodes[node.id];
            const pt = projectPoint(node.x, node.y, node.elevationM, visualMode);
            const leftPct = (pt.x / LOGICAL_W) * 100;
            const topPct = (pt.y / LOGICAL_H) * 100;
            return (
              <button
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.id)}
                onMouseEnter={() => setHoveredNodeId(node.id)}
                onMouseLeave={() => setHoveredNodeId(null)}
                style={{
                  left: `${leftPct}%`,
                  top: `${topPct}%`,
                }}
                aria-label={`Inspect ${node.name} (${node.code}), depth ${tel?.waterDepthM.toFixed(2) ?? '0.00'} meters`}
                aria-pressed={selectedNodeId === node.id}
                className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full focus-visible:outline-2 focus-visible:outline-white focus-visible:outline-offset-2 bg-transparent cursor-pointer"
              />
            );
          })}
        </div>
      </div>

      {/* Subtle Tactical Corner Reticles & Top-Left Live Badge */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 w-3.5 h-3.5 border-t border-l border-white/20" />
      <div className="pointer-events-none absolute top-2.5 right-2.5 w-3.5 h-3.5 border-t border-r border-white/20" />
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 w-3.5 h-3.5 border-b border-l border-white/20" />
      <div className="pointer-events-none absolute bottom-2.5 right-2.5 w-3.5 h-3.5 border-b border-r border-white/20" />

      <div className="pointer-events-none absolute top-3.5 left-4 z-20 inline-flex items-center gap-2 px-2.5 py-1 rounded-md bg-[#0B0B0E]/85 border border-white/[0.1] backdrop-blur-md text-[10px] font-mono text-zinc-300 tabular-nums">
        <span
          className={`w-1.5 h-1.5 rounded-full ${
            simulation.summary.maxDepthM >= 0.6
              ? 'bg-rose-400 animate-pulse'
              : simulation.summary.maxDepthM >= 0.25
                ? 'bg-amber-400 animate-pulse'
                : 'bg-emerald-400'
          }`}
        />
        <span className="text-white font-semibold">LIVE</span>
        <span className="text-zinc-600">·</span>
        <span>{params.rainfallMmHr} mm/hr</span>
        <span className="text-zinc-600">·</span>
        <span>{simulation.summary.maxDepthM.toFixed(2)}m peak</span>
      </div>

      {/* Top-Right Obsidian Zoom Controls */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1 p-1 rounded-lg bg-[#0B0B0E]/90 border border-white/[0.12] backdrop-blur-md">
        <button
          type="button"
          onClick={() => applyZoom(-0.25)}
          aria-label="Zoom out map"
          title="Zoom out"
          className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <span className="px-1.5 text-[10px] font-mono text-zinc-300 tabular-nums min-w-[34px] text-center">
          {zoom.toFixed(1)}x
        </span>
        <button
          type="button"
          onClick={() => applyZoom(0.25)}
          aria-label="Zoom in map"
          title="Zoom in"
          className="p-1.5 rounded-md text-zinc-300 hover:text-white hover:bg-white/[0.08] cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
          <button
            type="button"
            onClick={handleResetView}
            aria-label="Reset map view"
            title="Reset view"
            className="p-1.5 rounded-md text-zinc-400 hover:text-white hover:bg-white/[0.08] border-l border-white/[0.08] ml-0.5 pl-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Quiet, Uncluttered Bottom Telemetry Caption */}
      <div className="pointer-events-none absolute bottom-3 inset-x-4 flex items-center justify-between gap-3 text-[11px] font-mono text-zinc-500">
        <span className="truncate">
          <span className="text-zinc-300">{basinLocation.label}</span>
          <span className="mx-1.5 text-zinc-700">/</span>
          <span className="tabular-nums">
            {formatLatLngLabel(basinLocation.lat, basinLocation.lng)}
          </span>
        </span>
        <span className="hidden sm:inline-flex items-center gap-3 shrink-0">
          <span className="text-zinc-400">● Nominal</span>
          <span className="text-amber-400">▲ ≥0.15m</span>
          <span className="text-rose-400">✖ ≥0.45m</span>
          <span className="text-emerald-400">● Shelter</span>
        </span>
      </div>
    </div>
  );
};
