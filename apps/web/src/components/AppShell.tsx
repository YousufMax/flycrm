'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  CarFront,
  Cpu,
  FileSpreadsheet,
  FolderLock,
  Globe,
  GraduationCap,
  Handshake,
  HeartHandshake,
  LayoutDashboard,
  Menu,
  Palmtree,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Settings,
  Stethoscope,
  Ticket,
  UserCircle2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  BlockDrawer,
  IconButton,
  InitialsAvatar,
  focusRing,
} from '@/components/ui/app-dashboard-shell-utils/app-block-kit';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';

function AppShellInner({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const { t, toggleLocale } = useI18n();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentCat = searchParams?.get('category') ?? '';
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navGroups: Array<{
    label?: string;
    items: Array<{
      href: string;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      catCode?: string;
    }>;
  }> = [
    {
      items: [
        { href: '/', label: t.dashboard, icon: LayoutDashboard },
        { href: '/crm', label: t.crm, icon: Briefcase, badge: '14' },
        { href: '/travel-ops', label: 'All Service Files', icon: Plane },
        { href: '/finance', label: t.accounting, icon: FileSpreadsheet },
        { href: '/reports', label: 'BI & Analytics', icon: BarChart3 },
        { href: '/documents', label: t.documents, icon: FolderLock },
      ],
    },
    {
      label: 'Services',
      items: [
        { href: '/travel-ops?category=TOURIST_VISA', label: 'Tourist Visa', icon: Plane, catCode: 'TOURIST_VISA' },
        { href: '/travel-ops?category=TOUR_PACKAGE', label: 'Tour Package', icon: Palmtree, catCode: 'TOUR_PACKAGE' },
        { href: '/travel-ops?category=INTERNATIONAL_STUDY', label: 'International Study', icon: GraduationCap, catCode: 'INTERNATIONAL_STUDY' },
        { href: '/travel-ops?category=DIGITAL_PRODUCTS', label: 'Digital Products', icon: Cpu, catCode: 'DIGITAL_PRODUCTS' },
        { href: '/travel-ops?category=FAMILY_VISA', label: 'Family Visa', icon: HeartHandshake, catCode: 'FAMILY_VISA' },
        { href: '/travel-ops?category=AIRPORT_PICKUPS', label: 'Airport Pickups', icon: CarFront, catCode: 'AIRPORT_PICKUPS' },
        { href: '/travel-ops?category=ATTRACTION_TOUR', label: 'Attraction & Tour', icon: Ticket, catCode: 'ATTRACTION_TOUR' },
        { href: '/travel-ops?category=FOREIGN_MEDICAL', label: 'Foreign Medical', icon: Stethoscope, catCode: 'FOREIGN_MEDICAL' },
        { href: '/travel-ops?category=PARTNERSHIP', label: 'Partnership', icon: Handshake, catCode: 'PARTNERSHIP' },
        { href: '/travel-ops?category=HOTEL_RESERVATION', label: 'Hotel Reservation', icon: Building2, catCode: 'HOTEL_RESERVATION' },
      ],
    },
    {
      label: 'Organization & Portals',
      items: [
        { href: '/directory', label: 'Employee Directory', icon: Users },
        { href: '/employees', label: 'HR Admin Panel', icon: Users },
        { href: '/roles-permissions', label: 'Roles & Permissions', icon: FolderLock },
        { href: '/admin-config', label: 'Admin Config Center', icon: Settings },
        { href: '/onboarding', label: t.onboarding, icon: UserPlus, badge: 'New' },
        { href: '/portals', label: t.portals, icon: UserCircle2 },
        { href: '/login', label: 'Switch Account', icon: Users },
      ],
    },
  ];

  const activeItem =
    navGroups
      .flatMap((g) => g.items)
      .find((i) =>
        i.catCode
          ? pathname === '/travel-ops' && currentCat === i.catCode
          : i.href === pathname && !currentCat,
      ) ?? navGroups[0].items[0];
  const pageTitle = title ?? activeItem.label;

  const sidebarContent = (isDrawer: boolean) => (
    <>
      <div
        className={cn(
          'flex h-14 shrink-0 items-center gap-2 border-b border-slate-200',
          !isDrawer && collapsed ? 'justify-center px-2' : 'px-3',
        )}
      >
        <Link
          href="/"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] p-1.5 hover:bg-slate-100"
        >
          <img
            src="/assets/logo.jpg"
            alt="Fly Foreign"
            className="size-8 shrink-0 rounded-[9px] object-cover ring-1 ring-[#E2136E]/25"
          />
          {(isDrawer || !collapsed) && (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-bold leading-tight text-slate-900">
                Fly Foreign
              </span>
              <span className="block truncate text-[11.5px] leading-tight text-slate-500">
                Enterprise ERP
              </span>
            </span>
          )}
        </Link>
        {isDrawer && (
          <IconButton label="Close menu" size="sm" onClick={() => setDrawerOpen(false)}>
            <X />
          </IconButton>
        )}
      </div>

      <nav className={cn('flex-1 overflow-y-auto py-3', !isDrawer && collapsed ? 'px-2' : 'px-2.5')}>
        {navGroups.map((group, gi) => (
          <div key={gi} className={cn(gi > 0 && 'mt-5')}>
            {group.label && (isDrawer || !collapsed) && (
              <h2 className="mb-1.5 px-2.5 font-mono text-[10.5px] uppercase tracking-[0.1em] text-slate-400">
                {group.label}
              </h2>
            )}
            <ul className="flex flex-col gap-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const isActive = item.catCode
                  ? pathname === '/travel-ops' && currentCat === item.catCode
                  : pathname === item.href && !currentCat;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setDrawerOpen(false)}
                      title={!isDrawer && collapsed ? item.label : undefined}
                      className={cn(
                        'group relative flex h-9 items-center gap-2.5 rounded-[9px] text-[13.5px] transition-colors',
                        !isDrawer && collapsed ? 'justify-center px-0' : 'px-2.5',
                        isActive
                          ? 'bg-[#E2136E]/10 font-semibold text-[#E2136E]'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                        focusRing,
                      )}
                    >
                      {isActive && (
                        <span className="absolute -left-2.5 top-2 h-5 w-[3px] rounded-r-full bg-[#E2136E]" />
                      )}
                      <Icon className="size-[17px] shrink-0" />
                      {(isDrawer || !collapsed) && (
                        <>
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {item.badge && (
                            <span
                              className={cn(
                                'rounded-[6px] px-1.5 py-px font-mono text-[11px]',
                                item.badge === 'New'
                                  ? 'bg-[#E2136E] text-white'
                                  : 'bg-slate-100 text-slate-600',
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0 border-t border-slate-200 p-2.5">
        <div className={cn('flex items-center gap-1', !isDrawer && collapsed && 'flex-col')}>
          <div className="flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] p-1.5">
            <InitialsAvatar name="Yousuf" size={28} />
            {(isDrawer || !collapsed) && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-semibold text-slate-900">
                  Yousuf
                </span>
                <span className="block truncate text-[11px] text-slate-500">
                  yousuf91013@gmail.com
                </span>
              </span>
            )}
          </div>
          {!isDrawer && (
            <IconButton
              label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              size="sm"
              onClick={() => setCollapsed((v) => !v)}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </IconButton>
          )}
        </div>
      </div>
    </>
  );

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-900">
      <aside
        className={cn(
          'hidden h-full shrink-0 flex-col border-r border-slate-200 bg-white transition-[width] duration-200 md:flex',
          collapsed ? 'w-[64px]' : 'w-[244px]',
        )}
      >
        {sidebarContent(false)}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
          <div className="flex items-center gap-2">
            <IconButton
              label="Open navigation"
              className="md:hidden"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu />
            </IconButton>
            <ol className="flex items-center gap-1.5 text-[13px]">
              <li className="hidden text-slate-500 sm:block">Fly Foreign</li>
              <li className="hidden text-slate-300 sm:block">/</li>
              <li className="font-semibold text-slate-900">{pageTitle}</li>
            </ol>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLocale}
              className="btn-zoom inline-flex h-8 items-center gap-1.5 rounded-[9px] border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:border-[#E2136E]/40"
            >
              <Globe className="size-3.5 text-[#E2136E]" />
              {t.languageLabel}
            </button>
            <Link
              href="/documents"
              aria-label="Notifications"
              className="relative inline-flex size-8 items-center justify-center rounded-[9px] text-slate-600 hover:bg-slate-100"
            >
              <Bell className="size-4" />
              <span className="absolute right-2 top-2 size-1.5 rounded-full bg-[#E2136E]" />
            </Link>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1280px] px-4 py-6 lg:px-6">{children}</div>
        </main>
      </div>

      <BlockDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} label="Navigation">
        {sidebarContent(true)}
      </BlockDrawer>
    </div>
  );
}

export function AppShell({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#fafafa]">{children}</div>}>
      <AppShellInner title={title}>{children}</AppShellInner>
    </Suspense>
  );
}
