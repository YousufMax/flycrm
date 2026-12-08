'use client';

import React, { useMemo } from 'react';

// Deterministic Code-39 barcode encoding for alphanumeric Customer / Barcode IDs
const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
};

export function BarcodeSvg({
  value,
  height = 48,
  showText = true,
  className = '',
}: {
  value: string;
  height?: number;
  showText?: boolean;
  className?: string;
}) {
  const { bars, totalWidth } = useMemo(() => {
    const clean = `*${(value || 'FFBC-000000')
      .toUpperCase()
      .replace(/[^0-9A-Z\-. ]/g, '-')}*`;
    const narrow = 2;
    const wide = 5;
    const gap = 2;
    const rects: Array<{ x: number; w: number }> = [];
    let x = 8;

    for (let c = 0; c < clean.length; c++) {
      const pattern = CODE39_MAP[clean[c]] ?? CODE39_MAP['-'];
      for (let i = 0; i < pattern.length; i++) {
        const w = pattern[i] === 'w' ? wide : narrow;
        if (i % 2 === 0) {
          rects.push({ x, w });
        }
        x += w;
      }
      x += gap;
    }

    return { bars: rects, totalWidth: x + 8 };
  }, [value]);

  return (
    <div className={`inline-flex flex-col items-center ${className}`}>
      <svg
        viewBox={`0 0 ${totalWidth} ${height}`}
        className="h-auto w-full max-w-[260px] rounded bg-white p-1"
        role="img"
        aria-label={`Barcode ${value}`}
      >
        <rect x="0" y="0" width={totalWidth} height={height} fill="#ffffff" />
        {bars.map((b, idx) => (
          <rect
            key={idx}
            x={b.x}
            y={4}
            width={b.w}
            height={height - 8}
            fill="#0f172a"
          />
        ))}
      </svg>
      {showText && (
        <span className="mt-1 font-mono text-[11px] font-semibold tracking-widest text-slate-700">
          {value}
        </span>
      )}
    </div>
  );
}
