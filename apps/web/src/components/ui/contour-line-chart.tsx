'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Layers, RotateCcw, Search, Table2, TrendingUp, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface ContourDataPoint {
  id: string;
  label: string;
  /** Lower ribbon value: e.g. Net Profit or Collected Paid (BDT) */
  base: number;
  /** Upper contour crest: e.g. Gross Selling Revenue or Total Invoiced (BDT) */
  top: number;
  /** Subtitle / category / destination */
  subtitle: string;
  /** Count of cases / invoices in this bucket */
  count?: number;
}

interface Point2D {
  x: number;
  y: number;
}

function computeCatmullRom(points: Point2D[], segments = 24): Point2D[] {
  if (points.length < 2) return points;
  const result: Point2D[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i === 0 ? i : i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2 < points.length ? i + 2 : i + 1];

    for (let s = 0; s < segments; s++) {
      const t = s / segments;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      result.push({ x, y });
    }
  }
  result.push(points[points.length - 1]);
  return result;
}

function formatCompactBdt(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (abs >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${Math.round(n)}`;
}

export interface ContourLineChartProps {
  title?: string;
  subtitle?: string;
  baseLabel?: string;
  topLabel?: string;
  spreadLabel?: string;
  /** Bottom-right summary pill title (e.g. Profit Margin or Collection Rate). */
  metricLabel?: string;
  /** What each plotted point represents (e.g. Categories or Invoices). */
  countUnit?: string;
  /** Singular entity label for the Top summary card (e.g. Sector or Invoice). */
  topEntityLabel?: string;
  data: ContourDataPoint[];
  className?: string;
}

export function ContourLineChart({
  title = 'Revenue & Net Profit Contour Graph',
  subtitle = 'Live multi-strata selling revenue vs net margin profile',
  baseLabel = 'Net Profit',
  topLabel = 'Gross Revenue',
  spreadLabel = 'Cost & Due Band',
  metricLabel = 'Profit Margin',
  countUnit = 'Categories',
  topEntityLabel,
  data,
  className,
}: ContourLineChartProps) {
  const resolvedTopEntity =
    topEntityLabel ?? (countUnit.toLowerCase() === 'invoices' ? 'Invoice' : 'Sector');
  const normalizedInitial = useMemo<ContourDataPoint[]>(() => {
    if (data && data.length >= 3) {
      return data.map((d) => ({
        ...d,
        base: Math.max(0, Number(d.base) || 0),
        top: Math.max(Math.max(0, Number(d.base) || 0), Number(d.top) || 0),
      }));
    }
    if (data && data.length > 0) {
      const padded = [...data];
      while (padded.length < 4) {
        const idx = padded.length + 1;
        padded.push({
          id: `pad-${idx}`,
          label: `Stage ${idx}`,
          base: 0,
          top: 0,
          subtitle: 'Projected Slot',
          count: 0,
        });
      }
      return padded.map((d) => ({
        ...d,
        base: Math.max(0, Number(d.base) || 0),
        top: Math.max(Math.max(0, Number(d.base) || 0), Number(d.top) || 0),
      }));
    }
    return [
      { id: '1', label: 'Tourist Visa', base: 42000, top: 85000, subtitle: 'UAE & Malaysia', count: 8 },
      { id: '2', label: 'Air Ticket', base: 28000, top: 74000, subtitle: 'International Routes', count: 5 },
      { id: '3', label: 'Tour Package', base: 36000, top: 68000, subtitle: 'Family Packages', count: 4 },
      { id: '4', label: 'Study Visa', base: 54000, top: 96000, subtitle: 'UK & Europe', count: 3 },
      { id: '5', label: 'Family Visa', base: 31000, top: 62000, subtitle: 'Middle East', count: 3 },
      { id: '6', label: 'Medical Visa', base: 24000, top: 49000, subtitle: 'India & Thailand', count: 2 },
    ];
  }, [data]);

  const [points, setPoints] = useState<ContourDataPoint[]>(normalizedInitial);
  const [layers, setLayers] = useState<number>(7);
  const [showAnnotations, setShowAnnotations] = useState<boolean>(true);
  const [showNodes, setShowNodes] = useState<boolean>(true);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [pinnedIdx, setPinnedIdx] = useState<number | null>(null);
  const [tooltipPos, setTooltipPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isTableOpen, setIsTableOpen] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    setPoints(normalizedInitial);
  }, [normalizedInitial]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const phaseRef = useRef<number>(0);
  const dimsRef = useRef<{ width: number; height: number; padLeft: number; padBottom: number }>({
    width: 820,
    height: 330,
    padLeft: 66,
    padBottom: 42,
  });

  const yMax = useMemo(() => {
    const peak = Math.max(1000, ...points.map((p) => Math.max(p.top, p.base)));
    return Math.ceil((peak * 1.18) / 1000) * 1000;
  }, [points]);

  const yTicks = useMemo(() => {
    return [1, 0.75, 0.5, 0.25, 0].map((r) => Math.round(yMax * r));
  }, [yMax]);

  const renderStateRef = useRef({
    points,
    layers,
    showNodes,
    hoveredIdx,
    pinnedIdx,
    yMax,
    yTicks,
  });

  useEffect(() => {
    renderStateRef.current = {
      points,
      layers,
      showNodes,
      hoveredIdx,
      pinnedIdx,
      yMax,
      yTicks,
    };
  }, [points, layers, showNodes, hoveredIdx, pinnedIdx, yMax, yTicks]);

  const idxToX = useCallback((idx: number, totalCount: number) => {
    const { width, padLeft } = dimsRef.current;
    const padRight = width < 640 ? 34 : 48;
    const plotW = Math.max(100, width - padLeft - padRight);
    return padLeft + (idx / Math.max(1, totalCount - 1)) * plotW;
  }, []);

  const valToY = useCallback((val: number, maxVal: number) => {
    const { height, padBottom } = dimsRef.current;
    const padTop = 22;
    const plotH = Math.max(100, height - padTop - padBottom);
    const norm = Math.max(0, Math.min(1, val / Math.max(1, maxVal)));
    return padTop + plotH * (1 - norm);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const drawOnceRef = { fn: null as (() => void) | null };

    const handleResize = () => {
      const rect = stage.getBoundingClientRect();
      const width = Math.max(280, rect.width || 720);
      const height = Math.max(290, rect.height || 330);
      const padLeft = width < 640 ? 52 : 68;
      const padBottom = 42;

      dimsRef.current = { width, height, padLeft, padBottom };

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawOnceRef.fn?.();
    };

    handleResize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(handleResize);
      ro.observe(stage);
    }
    window.addEventListener('resize', handleResize);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;

    const ensureCanvasSized = () => {
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      const width = Math.max(280, rect.width || 720);
      const height = Math.max(290, rect.height || 330);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        dimsRef.current = { width, height, padLeft: width < 640 ? 52 : 68, padBottom: 42 };
        canvas.width = targetW;
        canvas.height = targetH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const getBrandGradient = (alpha: number, width: number, padLeft: number) => {
      const grad = ctx.createLinearGradient(padLeft, 0, Math.max(width, padLeft + 10), 0);
      grad.addColorStop(0.0, `rgba(226, 19, 110, ${alpha})`);
      grad.addColorStop(0.38, `rgba(139, 92, 246, ${alpha})`);
      grad.addColorStop(0.72, `rgba(37, 99, 235, ${alpha})`);
      grad.addColorStop(1.0, `rgba(16, 185, 129, ${alpha})`);
      return grad;
    };

    const drawFrame = () => {
      ensureCanvasSized();
      const { width, height, padLeft, padBottom } = dimsRef.current;
      const padTop = 22;
      const bottom = height - padBottom;
      const {
        points: pts,
        layers: layerCount,
        showNodes: showPts,
        hoveredIdx: hov,
        pinnedIdx: pin,
        yMax: maxVal,
        yTicks: ticks,
      } = renderStateRef.current;

      ctx.clearRect(0, 0, width, height);

      // 1. Grid & Axes (Clean Apple Light Theme)
      ctx.save();
      ctx.font = "600 10.5px 'Plus Jakarta Sans', system-ui, sans-serif";
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';

      ticks.forEach((tick) => {
        const y = valToY(tick, maxVal);
        ctx.fillStyle = '#64748b';
        ctx.fillText(formatCompactBdt(tick), padLeft - 10, y);

        ctx.beginPath();
        ctx.moveTo(padLeft, y);
        ctx.lineTo(width - 16, y);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
        ctx.lineWidth = 1;
        ctx.stroke();
      });

      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const maxLabels = width < 480 ? 3 : width < 640 ? 4 : width < 960 ? 6 : 9;
      const labelStep = Math.max(1, Math.ceil(pts.length / maxLabels));
      const maxChars = width < 640 ? 9 : 13;

      pts.forEach((pt, idx) => {
        const x = idxToX(idx, pts.length);
        const isActive = idx === hov || idx === pin;

        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, bottom);
        ctx.strokeStyle = isActive
          ? 'rgba(226, 19, 110, 0.45)'
          : 'rgba(148, 163, 184, 0.12)';
        ctx.lineWidth = isActive ? 1.4 : 1;
        ctx.stroke();

        if (showPts && (idx % labelStep === 0 || isActive)) {
          ctx.fillStyle = isActive ? '#E2136E' : '#475569';
          ctx.font = isActive
            ? "700 10.5px 'Plus Jakarta Sans', system-ui, sans-serif"
            : "600 10px 'Plus Jakarta Sans', system-ui, sans-serif";
          const shortLbl =
            pt.label.length > maxChars ? `${pt.label.slice(0, maxChars - 1)}…` : pt.label;
          ctx.fillText(shortLbl, x, bottom + 10);
        }
      });
      ctx.restore();

      // 2. Multi-Strata Contour Waves
      const waveAmp = maxVal * 0.006;
      const baseNodes = pts.map((pt, idx) => {
        const subtleWave = Math.sin(phaseRef.current * 1.1 + idx * 0.7) * waveAmp;
        return {
          x: idxToX(idx, pts.length),
          y: valToY(Math.max(0, pt.base + subtleWave), maxVal),
        };
      });

      const smoothBase = computeCatmullRom(baseNodes, 24);
      if (smoothBase.length >= 2) {
        for (let layer = layerCount; layer >= 1; layer--) {
          const ratio = layer / layerCount;
          const alpha = 0.045 + (1 - ratio) * 0.11;

          const layerNodes = pts.map((pt, idx) => {
            const drift =
              Math.cos(phaseRef.current * 0.9 + idx * 0.55 + layer * 0.35) *
              (waveAmp * 1.2);
            const val = pt.base + (pt.top - pt.base) * ratio + drift;
            return {
              x: idxToX(idx, pts.length),
              y: valToY(Math.max(0, val), maxVal),
            };
          });

          const smoothLayer = computeCatmullRom(layerNodes, 24);

          ctx.save();
          ctx.beginPath();
          smoothLayer.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          for (let i = smoothBase.length - 1; i >= 0; i--) {
            ctx.lineTo(smoothBase[i].x, smoothBase[i].y);
          }
          ctx.closePath();
          ctx.fillStyle = getBrandGradient(alpha, width, padLeft);
          ctx.fill();

          ctx.beginPath();
          smoothLayer.forEach((p, i) => {
            if (i === 0) ctx.moveTo(p.x, p.y);
            else ctx.lineTo(p.x, p.y);
          });
          ctx.strokeStyle = getBrandGradient(0.22 + (1 - ratio) * 0.22, width, padLeft);
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }

        // Core Net Profit Ribbon
        ctx.save();
        ctx.beginPath();
        smoothBase.forEach((p, i) => {
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.strokeStyle = getBrandGradient(0.95, width, padLeft);
        ctx.lineWidth = 3.2;
        ctx.shadowColor = 'rgba(226, 19, 110, 0.28)';
        ctx.shadowBlur = 12;
        ctx.stroke();
        ctx.restore();

        // Markers & Crosshair
        pts.forEach((pt, idx) => {
          const x = idxToX(idx, pts.length);
          const yBase = valToY(pt.base, maxVal);
          const yTop = valToY(pt.top, maxVal);
          const isActive = idx === hov || idx === pin;

          if (isActive) {
            ctx.save();
            ctx.beginPath();
            ctx.moveTo(x, padTop);
            ctx.lineTo(x, bottom);
            ctx.strokeStyle = 'rgba(226, 19, 110, 0.75)';
            ctx.setLineDash([4, 4]);
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.setLineDash([]);

            ctx.beginPath();
            ctx.arc(x, yTop, 5, 0, Math.PI * 2);
            ctx.fillStyle = '#2563eb';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.beginPath();
            ctx.arc(x, yBase, 11, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(226, 19, 110, 0.16)';
            ctx.fill();
            ctx.restore();
          }

          if (showPts || isActive) {
            ctx.save();
            ctx.beginPath();
            ctx.arc(x, yBase, isActive ? 5.2 : 3.5, 0, Math.PI * 2);
            ctx.fillStyle = isActive ? '#E2136E' : '#ffffff';
            ctx.fill();
            ctx.strokeStyle = '#E2136E';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }
        });
      }

      phaseRef.current += 0.016;
      animId = requestAnimationFrame(drawFrame);
    };

    drawFrame();
    return () => cancelAnimationFrame(animId);
  }, [idxToX, valToY]);

  const handlePointerMove = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const relX = clientX - rect.left;
    const { width, height } = dimsRef.current;

    let nearestIdx = 0;
    let minDistance = Infinity;
    points.forEach((_, idx) => {
      const dist = Math.abs(idxToX(idx, points.length) - relX);
      if (dist < minDistance) {
        minDistance = dist;
        nearestIdx = idx;
      }
    });

    if (minDistance > 75) {
      setHoveredIdx(null);
      return;
    }

    setHoveredIdx(nearestIdx);
    const pt = points[nearestIdx];
    const sx = idxToX(nearestIdx, points.length);
    const sy = valToY(pt.top, yMax);
    const boxW = 236;
    const posX = sx + boxW + 20 > width ? Math.max(10, sx - boxW - 14) : sx + 14;
    const posY = Math.max(10, Math.min(height - 155, sy - 20));
    setTooltipPos({ x: posX, y: posY });
  };

  const handleValueEdit = (idx: number, field: 'base' | 'top', rawValue: string) => {
    const parsed = parseFloat(rawValue);
    if (Number.isNaN(parsed)) return;
    const safe = Math.max(0, parsed);
    setPoints((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const next = { ...item, [field]: safe };
        if (field === 'base' && next.base > next.top) next.top = next.base;
        if (field === 'top' && next.top < next.base) next.base = next.top;
        return next;
      }),
    );
  };

  const handleDownloadCsv = () => {
    const headers = ['Segment', 'Detail', topLabel, baseLabel, spreadLabel, 'Margin %'];
    const rows = points.map((p) => {
      const marginPct = p.top > 0 ? ((p.base / p.top) * 100).toFixed(1) : '0.0';
      return [
        `"${p.label.replace(/"/g, '""')}"`,
        `"${p.subtitle.replace(/"/g, '""')}"`,
        Math.round(p.top),
        Math.round(p.base),
        Math.round(p.top - p.base),
        marginPct,
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `fly-foreign-contour-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const totalTop = points.reduce((s, p) => s + p.top, 0);
  const totalBase = points.reduce((s, p) => s + p.base, 0);
  const peakTopIdx = points.reduce(
    (best, p, i) => (p.top > points[best].top ? i : best),
    0,
  );
  const peakBaseIdx = points.reduce(
    (best, p, i) => (p.base > points[best].base ? i : best),
    0,
  );

  const hoveredPoint = hoveredIdx !== null ? points[hoveredIdx] : null;
  const filteredRows = points
    .map((pt, idx) => ({ pt, idx }))
    .filter(({ pt }) => {
      const q = searchQuery.trim().toLowerCase();
      return (
        !q ||
        pt.label.toLowerCase().includes(q) ||
        pt.subtitle.toLowerCase().includes(q)
      );
    });

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-sm',
        className,
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-[#E2136E]" />
            <h3 className="text-sm font-extrabold tracking-tight text-slate-900">
              {title}
            </h3>
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-[#2563eb]" />
            {topLabel}:{' '}
            <strong className="tabular-nums text-slate-900">
              {Math.round(totalTop).toLocaleString()}
            </strong>
          </span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full bg-[#E2136E]" />
            {baseLabel}:{' '}
            <strong className="tabular-nums text-emerald-600">
              {Math.round(totalBase).toLocaleString()}
            </strong>
          </span>
        </div>
      </div>

      {/* Top Callout Summary Pills (Clickable to Pin) */}
      {showAnnotations && points.length > 0 && (
        <div className="grid grid-cols-1 gap-2.5 border-b border-slate-100 bg-slate-50/60 px-5 py-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() =>
              setPinnedIdx((prev) => (prev === peakTopIdx ? null : peakTopIdx))
            }
            className={cn(
              'rounded-xl border bg-white px-3.5 py-2.5 text-left transition hover:border-[#E2136E]/50',
              pinnedIdx === peakTopIdx
                ? 'border-[#E2136E] ring-2 ring-[#E2136E]/15'
                : 'border-slate-200/80',
            )}
          >
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Top {topLabel} {resolvedTopEntity}
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-slate-900">
                {points[peakTopIdx]?.label}
              </span>
              <span className="text-sm font-extrabold tabular-nums text-[#2563eb]">
                {Math.round(points[peakTopIdx]?.top ?? 0).toLocaleString()}
              </span>
            </div>
          </button>

          <button
            type="button"
            onClick={() =>
              setPinnedIdx((prev) => (prev === peakBaseIdx ? null : peakBaseIdx))
            }
            className={cn(
              'rounded-xl border bg-white px-3.5 py-2.5 text-left transition hover:border-[#E2136E]/50',
              pinnedIdx === peakBaseIdx
                ? 'border-[#E2136E] ring-2 ring-[#E2136E]/15'
                : 'border-slate-200/80',
            )}
          >
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Highest {baseLabel}
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="truncate text-xs font-bold text-slate-900">
                {points[peakBaseIdx]?.label}
              </span>
              <span className="text-sm font-extrabold tabular-nums text-emerald-600">
                {Math.round(points[peakBaseIdx]?.base ?? 0).toLocaleString()}
              </span>
            </div>
          </button>

          <div className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-2.5">
            <div className="text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              {metricLabel}
            </div>
            <div className="mt-0.5 flex items-baseline justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">
                {points.length} {countUnit}
              </span>
              <span className="text-sm font-extrabold tabular-nums text-[#E2136E]">
                {totalTop > 0 ? ((totalBase / totalTop) * 100).toFixed(1) : '0.0'}%
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main 60fps Catmull-Rom Contour Canvas */}
      <div ref={stageRef} className="relative h-[320px] w-full select-none">
        <canvas
          ref={canvasRef}
          onMouseMove={(e) => handlePointerMove(e.clientX)}
          onMouseLeave={() => setHoveredIdx(null)}
          onClick={() => {
            if (hoveredIdx !== null) {
              setPinnedIdx((prev) => (prev === hoveredIdx ? null : hoveredIdx));
            }
          }}
          onTouchMove={(e) => {
            if (e.touches?.[0]) handlePointerMove(e.touches[0].clientX);
          }}
          onTouchEnd={() => setHoveredIdx(null)}
          className="block h-full w-full cursor-crosshair touch-pan-y"
        />

        {/* Hover Crosshair Tooltip */}
        {hoveredPoint && hoveredIdx !== null && (
          <div
            style={{ left: `${tooltipPos.x}px`, top: `${tooltipPos.y}px` }}
            className="pointer-events-none absolute z-20 w-[236px] rounded-2xl border border-slate-200 bg-white/95 p-3.5 text-xs shadow-xl backdrop-blur-md"
          >
            <div className="mb-1 flex items-center justify-between border-b border-slate-100 pb-1.5">
              <span className="truncate font-bold text-slate-900">
                {hoveredPoint.label}
              </span>
              {hoveredPoint.count !== undefined && (
                <span className="rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-bold text-[#E2136E]">
                  {hoveredPoint.count} files
                </span>
              )}
            </div>
            <div className="mb-2 truncate text-[11px] font-medium text-slate-500">
              {hoveredPoint.subtitle}
            </div>
            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span className="text-slate-500">{topLabel}:</span>
                <span className="font-bold tabular-nums text-[#2563eb]">
                  {Math.round(hoveredPoint.top).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{baseLabel}:</span>
                <span className="font-bold tabular-nums text-emerald-600">
                  {Math.round(hoveredPoint.base).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">{spreadLabel}:</span>
                <span className="font-semibold tabular-nums text-slate-700">
                  {Math.round(hoveredPoint.top - hoveredPoint.base).toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-1">
                <span className="text-slate-500">Ratio:</span>
                <span className="font-extrabold tabular-nums text-[#E2136E]">
                  {hoveredPoint.top > 0
                    ? ((hoveredPoint.base / hoveredPoint.top) * 100).toFixed(1)
                    : '0.0'}
                  %
                </span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-2.5 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => setShowAnnotations((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition',
              showAnnotations
                ? 'border-[#E2136E]/30 bg-pink-50/70 text-[#E2136E]'
                : 'border-slate-200 bg-white text-slate-600',
            )}
          >
            Highlights
          </button>

          <button
            type="button"
            onClick={() => setShowNodes((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition',
              showNodes
                ? 'border-[#E2136E]/30 bg-pink-50/70 text-[#E2136E]'
                : 'border-slate-200 bg-white text-slate-600',
            )}
          >
            Labels
          </button>

          <div className="hidden items-center gap-2 text-slate-600 sm:flex">
            <Layers className="h-3.5 w-3.5 text-slate-400" />
            <span className="text-[11px] font-medium">Layers:</span>
            <input
              type="range"
              min={4}
              max={10}
              value={layers}
              onChange={(e) => setLayers(parseInt(e.target.value, 10) || 7)}
              className="h-1.5 w-20 cursor-pointer accent-[#E2136E]"
            />
            <span className="font-bold tabular-nums text-slate-800">{layers}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 transition hover:border-[#E2136E] hover:text-[#E2136E]"
          >
            <Download className="h-3.5 w-3.5" />
            CSV
          </button>
          <button
            type="button"
            onClick={() => setIsTableOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#E2136E] px-3.5 py-1.5 font-semibold text-white shadow-xs transition hover:bg-[#c8105f]"
          >
            <Table2 className="h-3.5 w-3.5" />
            Data Table
          </button>
        </div>
      </div>

      {/* Interactive Dataset & Target Simulator Modal */}
      {isTableOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsTableOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
        >
          <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4">
              <div>
                <h4 className="text-sm font-extrabold text-slate-900">
                  {title} — Data Breakdown
                </h4>
                <p className="text-[11px] text-slate-500">
                  Click a row to highlight it on the chart, or edit numbers to test targets.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPoints(normalizedInitial);
                    setPinnedIdx(null);
                    setSearchQuery('');
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#E2136E] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#c8105f]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setIsTableOpen(false)}
                  className="rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="border-b border-slate-100 bg-slate-50/70 px-6 py-2.5">
              <div className="relative max-w-xs">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter sector or destination..."
                  className="h-8 w-full rounded-xl border border-slate-200 bg-white pl-8 pr-3 text-xs outline-none focus:border-[#E2136E]"
                />
              </div>
            </div>

            <div className="flex-1 overflow-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5 font-semibold">Segment</th>
                    <th className="px-4 py-2.5 font-semibold">Detail</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{topLabel}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{baseLabel}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">{spreadLabel}</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Ratio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.map(({ pt, idx }) => {
                    const ratio = pt.top > 0 ? ((pt.base / pt.top) * 100).toFixed(1) : '0.0';
                    const isPinned = pinnedIdx === idx;
                    return (
                      <tr
                        key={pt.id}
                        className={cn(
                          'hover:bg-slate-50/80',
                          isPinned && 'bg-pink-50/50',
                        )}
                      >
                        <td
                          onClick={() =>
                            setPinnedIdx((prev) => (prev === idx ? null : idx))
                          }
                          className="cursor-pointer px-4 py-2.5 font-bold text-slate-900"
                        >
                          {pt.label}{' '}
                          {isPinned && (
                            <span className="ml-1 rounded bg-[#E2136E] px-1.5 py-0.5 text-[10px] text-white">
                              Pinned
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-slate-500">{pt.subtitle}</td>
                        <td className="px-4 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={Math.round(pt.top)}
                            onChange={(e) => handleValueEdit(idx, 'top', e.target.value)}
                            placeholder="Enter upper value"
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-semibold tabular-nums"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <input
                            type="number"
                            min={0}
                            value={Math.round(pt.base)}
                            onChange={(e) => handleValueEdit(idx, 'base', e.target.value)}
                            placeholder="Enter base value"
                            className="w-24 rounded-lg border border-slate-200 bg-white px-2 py-1 text-right font-semibold tabular-nums text-emerald-700"
                          />
                        </td>
                        <td className="px-4 py-2.5 text-right font-medium tabular-nums text-slate-600">
                          {Math.round(pt.top - pt.base).toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5 text-right font-bold tabular-nums text-[#E2136E]">
                          {ratio}%
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default ContourLineChart;
