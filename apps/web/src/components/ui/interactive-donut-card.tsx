"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { DonutChart, type DonutChartSegment } from "@/components/ui/donut-chart";
import { cn } from "@/lib/utils";

export function InteractiveDonutCard({
  title,
  totalLabel,
  data,
  valuePrefix = "",
  valueSuffix = "",
  centerTotalOverride,
  size = 210,
  strokeWidth = 24,
  className,
}: {
  title: string;
  totalLabel: string;
  data: DonutChartSegment[];
  valuePrefix?: string;
  valueSuffix?: string;
  centerTotalOverride?: number;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const [hoveredLabel, setHoveredLabel] = useState<string | null>(null);

  const safeData = data.filter((d) => d.value >= 0);
  const totalValue = safeData.reduce((sum, d) => sum + d.value, 0);
  const activeSegment = safeData.find((d) => d.label === hoveredLabel) ?? null;

  const displayValue = activeSegment
    ? activeSegment.value
    : centerTotalOverride !== undefined
      ? centerTotalOverride
      : totalValue;
  const displayLabel = activeSegment ? activeSegment.label : totalLabel;
  const displayPct =
    activeSegment && totalValue > 0
      ? Math.round((activeSegment.value / totalValue) * 100)
      : null;

  const formatNum = (n: number) =>
    `${valuePrefix}${Math.round(n * 10) / 10}${valueSuffix}`.replace(
      /(\d)(?=(\d{3})+(?!\d))/g,
      "$1,"
    );

  const badgeVal =
    centerTotalOverride !== undefined ? centerTotalOverride : totalValue;

  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm",
        className
      )}
    >
      <div className="mb-4 flex w-full items-center justify-between">
        <h3 className="text-sm font-bold tracking-tight text-slate-900">
          {title}
        </h3>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">
          {formatNum(badgeVal)}
        </span>
      </div>

      <div className="my-1 flex items-center justify-center">
        <DonutChart
          data={safeData}
          totalValue={totalValue}
          size={size}
          strokeWidth={strokeWidth}
          animationDuration={0.9}
          animationDelayPerSegment={0.05}
          highlightOnHover={true}
          activeLabel={hoveredLabel}
          onSegmentHover={(seg) => setHoveredLabel(seg?.label ?? null)}
          centerContent={
            <AnimatePresence mode="wait">
              <motion.div
                key={displayLabel}
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="flex flex-col items-center justify-center px-2 text-center"
              >
                <p className="max-w-[130px] truncate text-[11px] font-medium text-slate-500">
                  {displayLabel}
                </p>
                <p className="mt-0.5 text-xl font-extrabold tracking-tight tabular-nums text-slate-900">
                  {formatNum(displayValue)}
                </p>
                {displayPct !== null && (
                  <p className="text-[11px] font-bold text-[#E2136E]">
                    {displayPct}%
                  </p>
                )}
              </motion.div>
            </AnimatePresence>
          }
        />
      </div>

      <div className="mt-4 w-full space-y-1.5 border-t border-slate-100 pt-3">
        {safeData.map((segment) => {
          const pct =
            totalValue > 0 ? Math.round((segment.value / totalValue) * 100) : 0;
          const isHovered = hoveredLabel === segment.label;
          return (
            <div
              key={segment.label}
              onMouseEnter={() => setHoveredLabel(segment.label)}
              onMouseLeave={() => setHoveredLabel(null)}
              className={cn(
                "flex cursor-pointer items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 text-xs transition-colors",
                isHovered ? "bg-slate-100/90" : "hover:bg-slate-50"
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: segment.color }}
                />
                <span className="truncate font-medium text-slate-700">
                  {segment.label}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 tabular-nums">
                <span className="text-[11px] text-slate-400">{pct}%</span>
                <span className="font-bold text-slate-900">
                  {formatNum(segment.value)}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
