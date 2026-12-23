'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

export interface CompanySettings {
  companyName: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  logoUrl: string | null;
  footerText: string;
  termsEnabled: boolean;
  termsText: string;
  updatedAt: string | null;
}

export const DEFAULT_COMPANY_SETTINGS: CompanySettings = {
  companyName: 'Fly Foreign',
  email: 'flyforeign.info@gmail.com',
  phone: '09696-709431',
  website: 'www.flyforeign.info',
  address: '',
  logoUrl: null,
  footerText: '',
  termsEnabled: true,
  termsText: '',
  updatedAt: null,
};

// Module-level snapshot so non-React PDF generators automatically read live company settings.
let currentSnapshot: CompanySettings = { ...DEFAULT_COMPANY_SETTINGS };

export function getCompanySettingsSnapshot(): CompanySettings {
  return currentSnapshot;
}

function detectIconMime(href: string): string {
  const dataMatch = href.match(/^data:(image\/[a-z0-9.+-]+);/i);
  if (dataMatch) return dataMatch[1].toLowerCase();
  const clean = href.split('?')[0].toLowerCase();
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.ico')) return 'image/x-icon';
  return 'image/png';
}

function setDocumentFavicons(href: string, mimeType: string) {
  // Update existing icon links IN PLACE — NEVER call el.remove() on React 19 / Next.js
  // managed <head> nodes, or React's reconciler crashes with "Cannot read properties of null (reading 'removeChild')"!
  const existing = document.querySelectorAll<HTMLLinkElement>(
    'link[rel*="icon"], link[rel="apple-touch-icon"]',
  );
  const seenRels = new Set<string>();
  existing.forEach((link) => {
    seenRels.add(link.rel);
    link.removeAttribute('sizes');
    if (mimeType) link.type = mimeType;
    if (link.href !== href) link.href = href;
  });

  for (const rel of ['icon', 'shortcut icon', 'apple-touch-icon']) {
    if (!seenRels.has(rel)) {
      const link = document.createElement('link');
      link.rel = rel;
      link.setAttribute('data-dynamic-favicon', '1');
      if (mimeType) link.type = mimeType;
      link.href = href;
      document.head.appendChild(link);
    }
  }
}

function rasterizeFavicon(src: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 64;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(src);
        ctx.clearRect(0, 0, size, size);
        const scale = Math.min(size / img.naturalWidth, size / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        resolve(canvas.toDataURL('image/png'));
      } catch {
        resolve(src);
      }
    };
    img.onerror = () => resolve(src);
    img.src = src;
  });
}

function applyBrowserBranding(settings: CompanySettings) {
  if (typeof document === 'undefined') return;
  const rawHref = settings.logoUrl || '/fly-foreign-logo.png';
  const cacheBust =
    !rawHref.startsWith('data:') && settings.updatedAt
      ? `${rawHref.includes('?') ? '&' : '?'}v=${encodeURIComponent(settings.updatedAt)}`
      : '';
  const iconHref = `${rawHref}${cacheBust}`;
  const mimeType = detectIconMime(rawHref);

  // Immediately replace all existing icon links
  setDocumentFavicons(iconHref, mimeType);

  // Rasterize custom logo (especially large JPEG data URLs) into a crisp 64x64 PNG favicon
  if (settings.logoUrl) {
    rasterizeFavicon(settings.logoUrl).then((pngDataUrl) => {
      if (pngDataUrl.startsWith('data:image/png')) {
        setDocumentFavicons(pngDataUrl, 'image/png');
      }
    });
  }

  if (settings.companyName && settings.companyName.trim()) {
    const cleanName = settings.companyName.trim();
    if (document.title === 'Fly Foreign' || !document.title.trim()) {
      document.title = cleanName;
    }
  }
}

interface CompanySettingsContextValue {
  settings: CompanySettings;
  loading: boolean;
  refresh: () => Promise<void>;
  setLocalSettings: (next: CompanySettings) => void;
}

const CompanySettingsContext = createContext<CompanySettingsContextValue>({
  settings: DEFAULT_COMPANY_SETTINGS,
  loading: false,
  refresh: async () => {},
  setLocalSettings: () => {},
});

export function CompanySettingsProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<CompanySettings>(currentSnapshot);
  const [loading, setLoading] = useState(true);

  const applyAndStore = useCallback((next: CompanySettings) => {
    currentSnapshot = next;
    setSettings(next);
    applyBrowserBranding(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const pathname =
        typeof window !== 'undefined' ? window.location.pathname : '';
      const isPublicRoute =
        pathname.startsWith('/login') ||
        pathname.startsWith('/forgot-password') ||
        pathname.startsWith('/track') ||
        pathname.startsWith('/verify');

      let res: Response;
      if (isPublicRoute) {
        // Avoid noisy 401 console errors on public auth pages
        res = await fetch(`${API_BASE}/config-center/company-settings/public`, {
          cache: 'no-store',
        });
      } else {
        res = await fetch(`${API_BASE}/config-center/company-settings`, {
          credentials: 'include',
          cache: 'no-store',
        });
        if (!res.ok && (res.status === 401 || res.status === 403)) {
          res = await fetch(`${API_BASE}/config-center/company-settings/public`, {
            cache: 'no-store',
          });
        }
      }
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === 'object') {
        applyAndStore({
          companyName: data.companyName || DEFAULT_COMPANY_SETTINGS.companyName,
          email: typeof data.email === 'string' ? data.email : '',
          phone: typeof data.phone === 'string' ? data.phone : '',
          website: typeof data.website === 'string' ? data.website : '',
          address: typeof data.address === 'string' ? data.address : '',
          logoUrl: typeof data.logoUrl === 'string' && data.logoUrl ? data.logoUrl : null,
          footerText: typeof data.footerText === 'string' ? data.footerText : '',
          termsEnabled: data.termsEnabled !== false,
          termsText: typeof data.termsText === 'string' ? data.termsText : '',
          updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
        });
      }
    } catch {
      // Unauthenticated pages (e.g., /login) fall back silently to defaults
    } finally {
      setLoading(false);
    }
  }, [applyAndStore]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <CompanySettingsContext.Provider
      value={{
        settings,
        loading,
        refresh,
        setLocalSettings: applyAndStore,
      }}
    >
      {children}
    </CompanySettingsContext.Provider>
  );
}

export function useCompanySettings() {
  return useContext(CompanySettingsContext);
}
