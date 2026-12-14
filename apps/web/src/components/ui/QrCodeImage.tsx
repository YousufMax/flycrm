'use client';

import React, { useEffect, useState } from 'react';
import { generateBrandedQrDataUrl } from '@/lib/branded-qr';

export function QrCodeImage({
  value,
  size = 68,
  className = '',
  alt = 'Verification QR Code',
}: {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) return;
    generateBrandedQrDataUrl(value, size * 4)
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!dataUrl) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`animate-pulse rounded-lg bg-slate-100 ${className}`}
      />
    );
  }

  return (
    <img
      src={dataUrl}
      alt={alt}
      width={size}
      height={size}
      className={`rounded-md border border-slate-200 bg-white p-0.5 ${className}`}
    />
  );
}
