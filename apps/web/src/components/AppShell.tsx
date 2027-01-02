'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Briefcase,
  Building2,
  CarFront,
  ChevronDown,
  ChevronUp,
  Clock,
  Cpu,
  FileSpreadsheet,
  FolderLock,
  FolderOpen,
  Globe,
  GraduationCap,
  Handshake,
  HeartHandshake,
  LayoutDashboard,
  LogOut,
  Menu,
  Palmtree,
  PanelLeftClose,
  PanelLeftOpen,
  Plane,
  Plus,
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
import { GlobalHeaderExtras } from '@/components/GlobalHeaderExtras';
import { LocaleCode, PermissionAction } from '@fly-foreign/shared';
import { useI18n } from '@/lib/i18n';
import { useCompanySettings } from '@/lib/company-settings';
import { clearPermissionsCache, usePermissions } from '@/lib/permissions';
import { cn } from '@/lib/utils';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

function AppShellInner({
  title,
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const { locale, t, setLocale } = useI18n();
  const { settings: company } = useCompanySettings();
  const { ctx, loading: permsLoading, verified: permsVerified, canAny } = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const currentCat = searchParams?.get('category') ?? '';
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [servicesOpen, setServicesOpen] = useState(Boolean(currentCat));
  const [orgOpen, setOrgOpen] = useState(true);
  const [accountOpen, setAccountOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [dynamicCategories, setDynamicCategories] = useState<
    Array<{ code: string; name: string; isEnabled: boolean }> | null
  >(null);
  const accountRef = useRef<HTMLDivElement>(null);

  const PUBLIC_SHELL_PREFIXES = ['/login', '/forgot-password', '/onboarding', '/track', '/verify'];
  const isPublicRoute = Boolean(
    pathname && PUBLIC_SHELL_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`)),
  );

  useEffect(() => {
    if (!permsLoading && !ctx && !isPublicRoute) {
      router.replace('/login');
    }
  }, [permsLoading, ctx, isPublicRoute, router]);

  useEffect(() => {
    if (permsLoading || !ctx) return;
    let active = true;
    const loadDynamicCategories = async () => {
      try {
        const res = await fetch(`${API_BASE}/config-center/categories`, {
          credentials: 'include',
        });
        if (!res.ok) return;
        const rows = await res.json();
        if (active && Array.isArray(rows)) {
          setDynamicCategories(
            rows.map((r: { code: string; name: string; isEnabled?: boolean }) => ({
              code: r.code,
              name: r.name,
              isEnabled: r.isEnabled !== false,
            })),
          );
        }
      } catch {
        // fall back to static service list if offline
      }
    };
    loadDynamicCategories();
    const onUpdated = () => loadDynamicCategories();
    window.addEventListener('ff:categories-updated', onUpdated);
    return () => {
      active = false;
      window.removeEventListener('ff:categories-updated', onUpdated);
    };
  }, [permsLoading, ctx]);

  useEffect(() => {
    setAvatarBroken(false);
  }, [ctx?.avatarDocId]);

  useEffect(() => {
    if (currentCat) setServicesOpen(true);
  }, [currentCat]);

  useEffect(() => {
    if (!accountOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (accountRef.current && !accountRef.current.contains(e.target as Node)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [accountOpen]);

  const handleShellLogout = async () => {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore offline
    }
    clearPermissionsCache();
    setAccountOpen(false);
    router.push('/login');
  };

  const [navLoading, setNavLoading] = useState(false);
  useEffect(() => {
    setNavLoading(false);
  }, [pathname, currentCat]);

  useEffect(() => {
    if (!navLoading) return;
    const timer = window.setTimeout(() => setNavLoading(false), 6000);
    return () => window.clearTimeout(timer);
  }, [navLoading]);

  const startNav = (href: string) => {
    const [targetPath, queryStr] = href.split('?');
    const targetCat = queryStr
      ? (new URLSearchParams(queryStr).get('category') ?? '')
      : '';
    if (targetPath !== pathname || targetCat !== currentCat) {
      setNavLoading(true);
    }
    setDrawerOpen(false);
  };

  const defaultServiceItems: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: string;
    catCode?: string;
    resources?: string[];
  }> = [
    { href: '/travel-ops?category=TOURIST_VISA', label: t.svcTouristVisa, icon: Plane, catCode: 'TOURIST_VISA', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=TOUR_PACKAGE', label: t.svcTourPackage, icon: Palmtree, catCode: 'TOUR_PACKAGE', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=INTERNATIONAL_STUDY', label: t.svcIntlStudy, icon: GraduationCap, catCode: 'INTERNATIONAL_STUDY', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=DIGITAL_PRODUCTS', label: t.svcDigitalProducts, icon: Cpu, catCode: 'DIGITAL_PRODUCTS', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=FAMILY_VISA', label: t.svcFamilyVisa, icon: HeartHandshake, catCode: 'FAMILY_VISA', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=AIRPORT_PICKUPS', label: t.svcAirportPickups, icon: CarFront, catCode: 'AIRPORT_PICKUPS', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=ATTRACTION_TOUR', label: t.svcAttractionTour, icon: Ticket, catCode: 'ATTRACTION_TOUR', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=FOREIGN_MEDICAL', label: t.svcForeignMedical, icon: Stethoscope, catCode: 'FOREIGN_MEDICAL', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=PARTNERSHIP', label: t.svcPartnership, icon: Handshake, catCode: 'PARTNERSHIP', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=HOTEL_RESERVATION', label: t.svcHotelReservation, icon: Building2, catCode: 'HOTEL_RESERVATION', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
    { href: '/travel-ops?category=AIR_TICKET', label: t.svcAirTicket, icon: Ticket, catCode: 'AIR_TICKET', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
  ];

  const categoryIconMap: Record<string, React.ComponentType<{ className?: string }>> = {
    TOURIST_VISA: Plane,
    TOUR_PACKAGE: Palmtree,
    INTERNATIONAL_STUDY: GraduationCap,
    DIGITAL_PRODUCTS: Cpu,
    FAMILY_VISA: HeartHandshake,
    AIRPORT_PICKUPS: CarFront,
    ATTRACTION_TOUR: Ticket,
    FOREIGN_MEDICAL: Stethoscope,
    PARTNERSHIP: Handshake,
    HOTEL_RESERVATION: Building2,
    AIR_TICKET: Ticket,
  };

  const categoryLabelMap: Record<string, string> = {
    TOURIST_VISA: t.svcTouristVisa,
    TOUR_PACKAGE: t.svcTourPackage,
    INTERNATIONAL_STUDY: t.svcIntlStudy,
    DIGITAL_PRODUCTS: t.svcDigitalProducts,
    FAMILY_VISA: t.svcFamilyVisa,
    AIRPORT_PICKUPS: t.svcAirportPickups,
    ATTRACTION_TOUR: t.svcAttractionTour,
    FOREIGN_MEDICAL: t.svcForeignMedical,
    PARTNERSHIP: t.svcPartnership,
    HOTEL_RESERVATION: t.svcHotelReservation,
    AIR_TICKET: t.svcAirTicket,
  };

  const dynamicServiceItems =
    dynamicCategories !== null
      ? dynamicCategories
          .filter((c) => c.isEnabled)
          .map((c) => ({
            href: `/travel-ops?category=${encodeURIComponent(c.code)}`,
            label: categoryLabelMap[c.code] ?? c.name,
            icon: categoryIconMap[c.code] ?? Briefcase,
            catCode: c.code,
            resources: ['crm', 'sales', 'customers', 'travel_ops'],
          }))
      : defaultServiceItems;

  const navGroups: Array<{
    label?: string;
    items: Array<{
      href: string;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: string;
      catCode?: string;
      resources?: string[];
    }>;
  }> = [
    {
      items: [
        { href: '/', label: t.dashboard, icon: LayoutDashboard, resources: ['dashboard'] },
        { href: '/crm', label: t.crm, icon: Briefcase, resources: ['crm', 'leads', 'customers'] },
        { href: '/travel-ops', label: t.allServiceFiles, icon: FolderOpen, resources: ['crm', 'sales', 'customers', 'travel_ops'] },
        { href: '/finance', label: t.accounting, icon: FileSpreadsheet, resources: ['invoices', 'income_expenses', 'accounting', 'payroll', 'commissions', 'commission', 'finance', 'accounts'] },
        { href: '/documents', label: t.documents, icon: FolderLock, resources: ['documents'] },
      ],
    },
    {
      label: t.servicesSection,
      items: dynamicServiceItems,
    },
    {
      label: t.orgPortalsSection,
      items: [
        { href: '/organization', label: t.branchManagement, icon: Building2, resources: ['organization', 'branches'] },
        { href: '/directory', label: t.empDirectory, icon: Users, resources: ['employees', 'hr'] },
        { href: '/attendance', label: t.attendanceLeave, icon: Clock, resources: ['attendance', 'leave_management'] },
        { href: '/roles-permissions', label: t.rolesPermissions, icon: FolderLock, resources: ['roles_permissions'] },
        { href: '/admin-config', label: t.adminConfigCenter, icon: Settings, resources: ['settings', 'system_config'] },
        { href: '/onboarding', label: t.onboarding, icon: UserPlus, badge: t.badgeNew, resources: ['onboarding'] },
        { href: '/track', label: t.clientLiveTracker, icon: Globe },
      ],
    },
  ];

  // Strict RBAC sidebar & route filtering (never flash admin links before permissions resolve)
  const visibleNavGroups = navGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (!item.resources || item.resources.length === 0) return true;
        if (permsLoading || !ctx) return false;
        return canAny(item.resources, PermissionAction.VIEW);
      }),
    }))
    .filter((group) => group.items.length > 0);

  const canCreateClient =
    permsLoading || !ctx ? false : canAny(['crm', 'customers'], PermissionAction.CREATE);

  const currentNavItem = navGroups
    .flatMap((g) => g.items)
    .find((i) =>
      i.catCode
        ? pathname === '/travel-ops' && currentCat === i.catCode
        : i.href === pathname || (i.href !== '/' && pathname?.startsWith(`${i.href}/`)),
    );

  const isNewRegistrationRoute = pathname === '/crm/new';

  const isRouteRestricted =
    Boolean(ctx) &&
    !ctx?.isOwnership &&
    (isNewRegistrationRoute
      ? !canAny(['crm', 'customers'], PermissionAction.CREATE)
      : Boolean(currentNavItem?.resources?.length) &&
        !canAny(currentNavItem!.resources!, PermissionAction.VIEW));

  const activeItem =
    navGroups
      .flatMap((g) => g.items)
      .find((i) =>
        i.catCode
          ? pathname === '/travel-ops' && currentCat === i.catCode
          : i.href === pathname && !currentCat,
      ) ?? navGroups[0].items[0];
  const rawTitle = title ?? activeItem.label;
  const pageTitle = t.pageTitleMap[rawTitle] ?? rawTitle;

  const sidebarContent = (isDrawer: boolean) => (
    <>
      <div
        className={cn(
          'flex shrink-0 items-center',
          !isDrawer && collapsed ? 'justify-center px-2 pt-3 pb-2' : 'justify-between px-5 pt-4 pb-2.5',
        )}
      >
        <Link
          href="/"
          aria-label={`${company.companyName} Home`}
          className={cn(
            'flex items-center justify-center rounded-2xl outline-none transition hover:opacity-90 focus-visible:ring-2 focus-visible:ring-[#E2136E]/25',
            !isDrawer && collapsed ? 'size-10' : 'w-full py-1',
          )}
        >
          {!isDrawer && collapsed ? (
            <img
              src={company.logoUrl || '/assets/logo.jpg'}
              alt={company.companyName}
              className="size-9 rounded-[10px] object-cover shadow-2xs ring-1 ring-slate-200/80"
            />
          ) : company.logoUrl ? (
            <div className="flex w-full items-center gap-2.5 px-1">
              <img
                src={company.logoUrl}
                alt={company.companyName}
                className="h-9 w-9 shrink-0 rounded-lg object-contain ring-1 ring-slate-200/80"
              />
              <span className="truncate text-sm font-extrabold tracking-tight text-slate-900">
                {company.companyName}
              </span>
            </div>
          ) : (
            <img
              src="/assets/fly-foreign-brand.png"
              alt={company.companyName}
              className="h-auto w-[156px] max-w-full object-contain"
            />
          )}
        </Link>
        {isDrawer && (
          <IconButton label="Close menu" size="sm" className="ml-2 shrink-0" onClick={() => setDrawerOpen(false)}>
            <X />
          </IconButton>
        )}
      </div>

      {/* Primary Quick Action Strip */}
      {canCreateClient && (
        <div className={cn('shrink-0 px-3 pt-3 pb-1', !isDrawer && collapsed && 'px-2')}>
          <Link
            href="/crm/new"
            onClick={() => startNav('/crm/new')}
            title={!isDrawer && collapsed ? 'New Customer & Application' : undefined}
            className={cn(
              'btn-zoom flex h-9 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#c8105f] text-xs font-semibold text-white shadow-sm shadow-[#E2136E]/25 transition hover:brightness-105',
              !isDrawer && collapsed ? 'w-9 px-0 mx-auto' : 'w-full px-3',
            )}
          >
            <Plus className="size-4 shrink-0" />
            {(isDrawer || !collapsed) && <span>{t.newRegistration}</span>}
          </Link>
        </div>
      )}

      <nav className={cn('sidebar-scroll min-h-0 flex-1 overflow-y-auto pt-2.5 pb-5', !isDrawer && collapsed ? 'px-2' : 'px-2.5')}>
        {visibleNavGroups.map((group, gi) => {
          const isServices = group.items.some((it) => Boolean(it.catCode));
          const isOrg = group.items.some((it) => it.href === '/directory');
          const isGroupOpen = isServices ? servicesOpen : isOrg ? orgOpen : true;
          const toggleGroup = () => {
            if (isServices) setServicesOpen((v) => !v);
            else if (isOrg) setOrgOpen((v) => !v);
          };
          const showLabels = isDrawer || !collapsed;

          return (
            <div key={gi} className={cn(gi > 0 && 'mt-3.5')}>
              {group.label && showLabels && (
                <button
                  type="button"
                  onClick={toggleGroup}
                  className="mb-1 flex w-full items-center justify-between rounded-lg px-2.5 py-1 text-left transition hover:bg-slate-100/70"
                >
                  <span className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.09em] text-slate-400">
                    {group.label}
                    <span className="rounded-full bg-slate-100 px-1.5 py-px text-[9.5px] font-semibold text-slate-500">
                      {group.items.length}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      'size-3.5 text-slate-400 transition-transform duration-200',
                      !isGroupOpen && '-rotate-90',
                    )}
                  />
                </button>
              )}
              {(!showLabels || isGroupOpen) && (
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
                          prefetch={true}
                          onClick={() => startNav(item.href)}
                          title={!isDrawer && collapsed ? item.label : undefined}
                          className={cn(
                            'group relative flex h-9 items-center gap-2.5 rounded-xl text-[13px] transition-colors duration-150 active:scale-[0.985]',
                            !isDrawer && collapsed ? 'justify-center px-0' : 'px-3',
                            isActive
                              ? 'font-semibold text-white'
                              : 'font-medium text-slate-600 hover:bg-slate-100/80 hover:text-slate-900',
                            focusRing,
                          )}
                        >
                          {isActive && (
                            <motion.span
                              layoutId={isDrawer ? 'drawerActivePill' : 'sidebarActivePill'}
                              transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                              className="pointer-events-none absolute inset-0 -z-0 rounded-xl bg-gradient-to-r from-[#E2136E] to-[#c8105f] shadow-sm shadow-[#E2136E]/25"
                            />
                          )}
                          <Icon
                            className={cn(
                              'pointer-events-none relative z-10 size-[16px] shrink-0 transition-colors duration-150',
                              isActive ? 'text-white' : 'text-slate-500 group-hover:text-slate-800',
                            )}
                          />
                          {showLabels && (
                            <>
                              <span className="relative z-10 min-w-0 flex-1 truncate">
                                {item.label}
                              </span>
                              {item.badge && (
                                <span
                                  className={cn(
                                    'relative z-10 rounded-full px-1.5 py-px text-[10px] font-semibold',
                                    isActive
                                      ? 'bg-white/20 text-white'
                                      : item.href === '/onboarding'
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
              )}
            </div>
          );
        })}
      </nav>

      <div ref={accountRef} className="relative shrink-0 border-t border-slate-200/75 p-2.5">
        <AnimatePresence>
          {accountOpen && (isDrawer || !collapsed) && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={{ duration: 0.14 }}
              className="absolute bottom-14 left-2.5 right-2.5 z-40 rounded-2xl border border-slate-200/90 bg-white/95 p-2 shadow-xl backdrop-blur-xl"
            >
              <div className="border-b border-slate-100 px-2.5 py-2">
                <div className="truncate text-xs font-bold text-slate-900">
                  {ctx?.username || ctx?.email?.split('@')[0] || 'Staff Member'}
                </div>
                <div className="truncate text-[11px] text-slate-500">
                  {ctx?.email || company.companyName}
                </div>
              </div>
              <div className="mt-1 space-y-0.5 text-xs">
                <Link
                  href="/"
                  onClick={() => {
                    setAccountOpen(false);
                    setDrawerOpen(false);
                  }}
                  className="flex items-center gap-2 rounded-xl px-2.5 py-2 font-medium text-slate-700 hover:bg-slate-100"
                >
                  <UserCircle2 className="size-3.5 text-slate-500" /> {t.myProfileWallet}
                </Link>
                <div className="flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 font-medium text-slate-700">
                  <span className="flex items-center gap-2">
                    <Globe className="size-3.5 text-slate-500" /> {t.languagePref}
                  </span>
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[10px] font-bold">
                    <button
                      type="button"
                      onClick={() => setLocale(LocaleCode.EN)}
                      className={cn(
                        'rounded-md px-2 py-0.5 outline-none transition',
                        locale === LocaleCode.EN ? 'bg-[#E2136E] text-white' : 'text-slate-600',
                      )}
                    >
                      EN
                    </button>
                    <button
                      type="button"
                      onClick={() => setLocale(LocaleCode.BN)}
                      className={cn(
                        'rounded-md px-2 py-0.5 outline-none transition',
                        locale === LocaleCode.BN ? 'bg-[#E2136E] text-white' : 'text-slate-600',
                      )}
                    >
                      বাংলা
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleShellLogout}
                  className="flex w-full items-center gap-2 rounded-xl px-2.5 py-2 font-semibold text-rose-600 hover:bg-rose-50"
                >
                  <LogOut className="size-3.5" /> {t.signOut}
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <div className={cn('flex items-center gap-1.5', !isDrawer && collapsed && 'flex-col')}>
          <button
            type="button"
            onClick={() => {
              if (!isDrawer && collapsed) setCollapsed(false);
              else setAccountOpen((v) => !v);
            }}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl p-1.5 text-left transition hover:bg-slate-100/80"
          >
            <div className="relative shrink-0">
              {ctx?.avatarDocId && !avatarBroken ? (
                <img
                  src={`${API_BASE}/documents/${ctx.avatarDocId}/file`}
                  alt={ctx.fullName || ctx.username || 'Staff'}
                  onError={() => setAvatarBroken(true)}
                  className="size-[30px] rounded-full object-cover ring-1 ring-slate-200"
                />
              ) : (
                <InitialsAvatar
                  name={ctx?.fullName || ctx?.username || ctx?.email?.split('@')[0] || 'Staff'}
                  size={30}
                />
              )}
              <span className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-white bg-emerald-500" />
            </div>
            {(isDrawer || !collapsed) && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-slate-900">
                    {ctx?.fullName || ctx?.username || ctx?.email?.split('@')[0] || 'Staff'}
                  </span>
                  <span className="block truncate text-[10.5px] text-slate-500">
                    {ctx?.category
                      ? ctx.category
                          .toLowerCase()
                          .replace(/_/g, ' ')
                          .replace(/\b\w/g, (c) => c.toUpperCase())
                      : 'Staff'}
                  </span>
                </span>
                <ChevronUp
                  className={cn(
                    'size-3.5 shrink-0 text-slate-400 transition-transform',
                    accountOpen && 'rotate-180',
                  )}
                />
              </>
            )}
          </button>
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

  if (!isPublicRoute && (!ctx || (!permsVerified && isRouteRestricted === false && Boolean(currentNavItem?.resources?.length)))) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#f8fafc] text-xs font-semibold text-slate-500">
        {permsLoading || !permsVerified ? 'Verifying workspace access...' : 'Redirecting to login...'}
      </div>
    );
  }

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#f8fafc] text-slate-900">
      {navLoading && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-0 right-0 top-0 z-[200] h-[2.5px] overflow-hidden bg-[#E2136E]/15"
        >
          <div className="h-full w-2/3 animate-pulse bg-gradient-to-r from-[#E2136E] via-pink-400 to-[#E2136E]" />
        </div>
      )}
      <aside
        className={cn(
          'hidden h-full shrink-0 flex-col border-r border-slate-200/80 bg-[#FBFBFD]/95 backdrop-blur-xl transition-[width] duration-200 lg:flex',
          collapsed ? 'w-[68px]' : 'w-[252px]',
        )}
      >
        {sidebarContent(false)}
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/80 bg-white/85 px-3.5 backdrop-blur-xl sm:px-4 lg:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <IconButton
              label="Open navigation"
              className="shrink-0 lg:hidden"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu />
            </IconButton>
            <ol className="flex min-w-0 items-center gap-1.5 text-[13px]">
              <li className="hidden shrink-0 text-slate-400 sm:block">{company.companyName}</li>
              <li className="hidden shrink-0 text-slate-300 sm:block">/</li>
              <li className="truncate font-semibold tracking-tight text-slate-900">
                {pageTitle}
              </li>
            </ol>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <GlobalHeaderExtras />
            <div
              role="group"
              aria-label="Language switcher"
              className="inline-flex h-8 shrink-0 items-center gap-0.5 rounded-xl border border-slate-200/90 bg-slate-100/80 p-0.5 shadow-2xs"
            >
              <button
                type="button"
                aria-pressed={locale === LocaleCode.EN}
                onClick={() => setLocale(LocaleCode.EN)}
                className={cn(
                  'inline-flex h-6.5 items-center rounded-[9px] px-2.5 text-[11px] font-bold tracking-tight outline-none transition focus-visible:ring-2 focus-visible:ring-[#E2136E]/30',
                  locale === LocaleCode.EN
                    ? 'bg-[#E2136E] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                EN
              </button>
              <button
                type="button"
                aria-pressed={locale === LocaleCode.BN}
                onClick={() => setLocale(LocaleCode.BN)}
                className={cn(
                  'inline-flex h-6.5 items-center rounded-[9px] px-2.5 text-[11px] font-bold outline-none transition focus-visible:ring-2 focus-visible:ring-[#E2136E]/30',
                  locale === LocaleCode.BN
                    ? 'bg-[#E2136E] text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900',
                )}
              >
                বাংলা
              </button>
            </div>
          </div>
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-[1280px] px-4 py-6 lg:px-6">
            {isRouteRestricted ? (
              <div className="mx-auto mt-12 max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
                <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                  <FolderLock className="h-6 w-6" />
                </div>
                <h2 className="text-base font-bold text-slate-900">Access Restricted</h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-500">
                  You don&apos;t have access to{' '}
                  <span className="font-semibold text-slate-700">{pageTitle}</span>. Ask your manager or admin if you need it.
                </p>
                <div className="mt-5 flex items-center justify-center gap-2">
                  <Link
                    href="/"
                    className="btn-zoom inline-flex h-9 items-center gap-1.5 rounded-xl bg-[#E2136E] px-4 text-xs font-semibold text-white shadow-sm hover:bg-[#c8105f]"
                  >
                    Go to Dashboard
                  </Link>
                  <Link
                    href="/attendance"
                    className="btn-zoom inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Attendance & Leave
                  </Link>
                </div>
              </div>
            ) : (
              children
            )}
          </div>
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
    <Suspense
      fallback={
        <div className="flex min-h-[100dvh] items-center justify-center bg-[#f8fafc] text-xs font-semibold text-slate-500">
          Loading workspace...
        </div>
      }
    >
      <AppShellInner title={title}>{children}</AppShellInner>
    </Suspense>
  );
}
