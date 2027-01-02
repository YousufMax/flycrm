'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Briefcase,
  FileSpreadsheet,
  LogOut,
  Plane,
  Search,
  Users,
  X,
} from 'lucide-react';
import { PermissionAction } from '@fly-foreign/shared';
import { clearPermissionsCache, usePermissions } from '@/lib/permissions';
import {
  NotificationsMenu,
  type BusinessNotification,
} from '@/components/ui/notifications-menu';
import { useI18n } from '@/lib/i18n';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';

interface QuickHit {
  id: string;
  kind: 'PAGE' | 'CUSTOMER' | 'CASE' | 'INVOICE' | 'EMPLOYEE';
  title: string;
  sub: string;
  href: string;
  resources?: string[];
  action?: PermissionAction;
}

const STATIC_PAGES: QuickHit[] = [
  { id: 'p-1', kind: 'PAGE', title: 'Dashboard', sub: 'Overview & charts', href: '/', resources: ['dashboard'] },
  { id: 'p-org', kind: 'PAGE', title: 'Branches', sub: 'Branches & office hours', href: '/organization', resources: ['organization', 'branches'] },
  { id: 'p-2', kind: 'PAGE', title: 'Clients & Leads', sub: 'Clients, inquiries & applicants', href: '/crm', resources: ['crm', 'leads', 'customers'] },
  { id: 'p-3', kind: 'PAGE', title: 'New Client', sub: 'Register a new client', href: '/crm/new', resources: ['crm', 'customers'], action: PermissionAction.CREATE },
  { id: 'p-4', kind: 'PAGE', title: 'Service Files', sub: 'Visa, tour & ticket files', href: '/travel-ops', resources: ['crm', 'sales', 'customers', 'travel_ops'] },
  { id: 'p-5', kind: 'PAGE', title: 'Finance & Billing', sub: 'Invoices, expenses & salary', href: '/finance', resources: ['invoices', 'income_expenses', 'accounting', 'payroll', 'commissions', 'commission', 'finance', 'accounts'] },
  { id: 'p-7', kind: 'PAGE', title: 'People Directory', sub: 'Employees, salaries & approvals', href: '/directory', resources: ['employees', 'hr'] },
  { id: 'p-8', kind: 'PAGE', title: 'Attendance & Leave', sub: 'Daily check-in & leave requests', href: '/attendance', resources: ['attendance', 'leave_management'] },
  { id: 'p-9', kind: 'PAGE', title: 'Live Tracker', sub: 'Track client applications', href: '/track' },
];

function makeInitials(name?: string | null): string {
  const parts = (name || 'FF').trim().split(/\s+/);
  if (parts.length === 1) return (parts[0].slice(0, 2) || 'FF').toUpperCase();
  return `${parts[0][0] ?? 'F'}${parts[1][0] ?? 'F'}`.toUpperCase();
}

function relativeTimeLabel(dateIso?: string | null): string {
  if (!dateIso) return 'Recent';
  const diffMs = Date.now() - new Date(dateIso).getTime();
  const mins = Math.max(1, Math.floor(diffMs / 60000));
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export function GlobalHeaderExtras() {
  const { t } = useI18n();
  const router = useRouter();
  const { ctx, canAny } = usePermissions();
  const [searchOpen, setSearchOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [records, setRecords] = useState<QuickHit[]>([]);
  const [rawAlerts, setRawAlerts] = useState<BusinessNotification[]>([]);
  const [readIds, setReadIds] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('ff_read_notifications_v1');
      if (saved) setReadIds(JSON.parse(saved));
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
        setBellOpen(false);
      } else if (e.key === 'Escape') {
        setSearchOpen(false);
        setBellOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!bellOpen) return;
    const onClick = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [bellOpen]);

  const loadLiveIndex = async () => {
    if (!ctx) return;
    setLoaded(true);
    try {
      const okEmpty = Promise.resolve({ ok: false, json: async () => [] } as unknown as Response);
      const canCrm = Boolean(ctx?.isOwnership) || canAny(['crm', 'customers'], PermissionAction.VIEW);
      const canCases = Boolean(ctx?.isOwnership) || canAny(['travel_ops', 'crm'], PermissionAction.VIEW);
      const canInv = Boolean(ctx?.isOwnership) || canAny(['finance', 'invoices', 'accounts'], PermissionAction.VIEW);
      const canEmp = Boolean(ctx?.isOwnership) || canAny(['onboarding', 'employees', 'hr'], PermissionAction.VIEW);
      const canComm = Boolean(ctx?.isOwnership) || canAny(['commissions', 'finance'], PermissionAction.VIEW);
      const canAtt = Boolean(ctx?.isOwnership) || canAny(['attendance', 'leave_management'], PermissionAction.VIEW);

      const [custR, caseR, invR, empR, expR, commR, myDashR, leavesR] = await Promise.all([
        canCrm ? fetch(`${API_BASE}/operations/customers`, { credentials: 'include' }) : okEmpty,
        canCases ? fetch(`${API_BASE}/operations/cases`, { credentials: 'include' }) : okEmpty,
        canInv ? fetch(`${API_BASE}/finance/invoices`, { credentials: 'include' }) : okEmpty,
        canEmp ? fetch(`${API_BASE}/employees`, { credentials: 'include' }) : okEmpty,
        canEmp ? fetch(`${API_BASE}/employees/contracts/expiring?days=30`, { credentials: 'include' }) : okEmpty,
        canComm ? fetch(`${API_BASE}/finance/commissions`, { credentials: 'include' }) : okEmpty,
        fetch(`${API_BASE}/employees/my-dashboard`, { credentials: 'include' }),
        canAtt ? fetch(`${API_BASE}/attendance/leaves`, { credentials: 'include' }) : okEmpty,
      ]);

      const hits: QuickHit[] = [];
      const financeAlerts: BusinessNotification[] = [];
      const opsAlerts: BusinessNotification[] = [];
      const hrAlerts: BusinessNotification[] = [];

      // Personal Salary Payout & Commission Alerts (for all employees)
      if (myDashR.ok) {
        const myDash = await myDashR.json();
        const myHist = Array.isArray(myDash?.history) ? myDash.history : [];
        for (const h of myHist.slice(0, 6)) {
          if (h.type === 'SALARY' && h.status === 'PAID') {
            financeAlerts.push({
              id: `al-mysal-${h.id}`,
              category: 'finance',
              user: { name: 'Fly Foreign Payroll', fallback: 'FP' },
              action: 'paid your',
              target: `${h.title} (${Number(h.amount || 0).toLocaleString()})`,
              content: h.source || 'Salary paid — open Dashboard to download your Corporate Payslip PDF.',
              timestamp: new Date(h.paidAt || h.earnedAt || Date.now()).toLocaleDateString('en-GB', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }),
              timeAgo: relativeTimeLabel(h.paidAt || h.earnedAt),
              isRead: false,
              primaryActionLabel: 'Download Payslip',
              primaryActionHref: '/',
              href: '/',
            });
          } else if (h.type === 'COMMISSION') {
            financeAlerts.push({
              id: `al-mycomm-${h.id}`,
              category: 'finance',
              user: { name: 'Commissions', fallback: 'CM' },
              action: h.status === 'SETTLED' || h.status === 'PAID' ? 'paid your commission' : 'added commission',
              target: `${Number(h.amount || 0).toLocaleString()}`,
              content: `${h.title} • ${h.source}`,
              timestamp: new Date(h.earnedAt || Date.now()).toLocaleDateString('en-GB', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }),
              timeAgo: relativeTimeLabel(h.earnedAt),
              isRead: false,
              primaryActionLabel: 'View History',
              primaryActionHref: '/',
              href: '/',
            });
          }
        }
      }

      // Leave Approval / Rejection / Pending Alerts (scoped automatically by backend)
      if (leavesR.ok) {
        const lvList = await leavesR.json();
        for (const lv of Array.isArray(lvList) ? lvList.slice(0, 6) : []) {
          const empName = lv.employee?.fullName || 'Staff Member';
          const statusLabel = String(lv.status || 'PENDING').toUpperCase();
          hrAlerts.push({
            id: `al-lv-${lv.id}-${statusLabel}`,
            category: 'hr',
            user: { name: empName, fallback: makeInitials(empName) },
            action:
              statusLabel === 'APPROVED'
                ? 'leave request APPROVED for'
                : statusLabel === 'REJECTED'
                  ? 'leave request REJECTED for'
                  : 'requested leave for',
            target: `${String(lv.leaveType || 'Leave').replace(/_/g, ' ')} (${Number(lv.daysCount || 1)}d)`,
            content: `${new Date(lv.startDate).toLocaleDateString()} – ${new Date(lv.endDate).toLocaleDateString()}${lv.reason ? ` • ${lv.reason}` : ''}`,
            timestamp: new Date(lv.createdAt || lv.startDate || Date.now()).toLocaleDateString('en-GB', {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
            }),
            timeAgo: relativeTimeLabel(lv.createdAt || lv.startDate),
            isRead: false,
            primaryActionLabel: 'Open Attendance',
            primaryActionHref: '/attendance',
            href: '/attendance',
          });
        }
      }

      if (custR.ok) {
        const custs = await custR.json();
        for (const c of Array.isArray(custs) ? custs.slice(0, 60) : []) {
          hits.push({
            id: `c-${c.id}`,
            kind: 'CUSTOMER',
            title: `${c.fullName} (${c.customerCode})`,
            sub: c.phone || 'Customer Profile',
            href: `/crm/${c.id}`,
          });
        }
      }

      if (caseR.ok) {
        const cases = await caseR.json();
        for (const sc of Array.isArray(cases) ? cases.slice(0, 60) : []) {
          hits.push({
            id: `sc-${sc.id}`,
            kind: 'CASE',
            title: `${sc.caseCode}${sc.orderCode ? ` / ${sc.orderCode}` : ''}`,
            sub: `${sc.customer?.fullName ?? 'Client'} • ${sc.category.replace(/_/g, ' ')} (${sc.destination ?? 'Global'})`,
            href: '/travel-ops',
          });
          if (
            opsAlerts.length < 6 &&
            (sc.status === 'DOCUMENTS_PENDING' ||
              sc.status === 'ADDITIONAL_DOCUMENTS_REQUIRED' ||
              sc.status === 'New Application')
          ) {
            const clientName = sc.customer?.fullName ?? 'Client File';
            opsAlerts.push({
              id: `al-case-${sc.id}`,
              category: 'operations',
              user: {
                name: clientName,
                fallback: makeInitials(clientName),
              },
              action: `file (${sc.status}) in`,
              target: `${sc.caseCode}${sc.destination ? ` • ${sc.destination}` : ''}`,
              content: `${sc.category.replace(/_/g, ' ')} • Selling ${Number(sc.sellingPrice || 0).toLocaleString()}`,
              timestamp: new Date(sc.createdAt || Date.now()).toLocaleDateString('en-GB', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }),
              timeAgo: relativeTimeLabel(sc.createdAt),
              isRead: false,
              primaryActionLabel: 'Live Tracker',
              primaryActionHref: `/track?code=${encodeURIComponent(sc.caseCode)}`,
              secondaryActionLabel: 'Travel Ops',
              secondaryActionHref: '/travel-ops',
              href: '/travel-ops',
            });
          }
        }
      }

      if (invR.ok) {
        const invs = await invR.json();
        for (const inv of Array.isArray(invs) ? invs.slice(0, 50) : []) {
          const totalAmt = Number(inv.totalAmount || 0);
          const paidAmt = Number(inv.paidAmount || 0);
          const due = Math.max(0, totalAmt - paidAmt);
          const clientName = inv.serviceCase?.customer?.fullName ?? 'Client Billing';
          hits.push({
            id: `inv-${inv.id}`,
            kind: 'INVOICE',
            title: inv.invoiceNumber,
            sub: `${clientName} • ${totalAmt.toLocaleString()} (${inv.status})`,
            href: '/finance',
          });
          if (due > 0 && financeAlerts.length < 6) {
            financeAlerts.push({
              id: `al-inv-${inv.id}`,
              category: 'finance',
              user: {
                name: clientName,
                fallback: makeInitials(clientName),
              },
              action: 'has unpaid invoice due on',
              target: inv.invoiceNumber,
              content: `Due ${due.toLocaleString()} (Paid ${paidAmt.toLocaleString()} of ${totalAmt.toLocaleString()})`,
              timestamp: new Date(inv.createdAt || Date.now()).toLocaleDateString('en-GB', {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }),
              timeAgo: relativeTimeLabel(inv.createdAt),
              isRead: false,
              file: inv.qrVerifyToken
                ? {
                    name: `${inv.invoiceNumber}.pdf`,
                    size: `Due ${due.toLocaleString()}`,
                    type: 'INV',
                    href: `/verify/${inv.qrVerifyToken}`,
                  }
                : undefined,
              primaryActionLabel: 'Record Payment',
              primaryActionHref: '/finance',
              href: '/finance',
            });
          }
        }
      }

      if (commR.ok) {
        const comms = await commR.json();
        const pendingComms = Array.isArray(comms)
          ? comms.filter((c: { status: string }) => c.status !== 'SETTLED' && c.status !== 'PAID')
          : [];
        if (pendingComms.length > 0) {
          const totalComm = pendingComms.reduce(
            (s: number, c: { commissionAmt: string }) => s + Number(c.commissionAmt || 0),
            0,
          );
          financeAlerts.unshift({
            id: `al-comm-summary`,
            category: 'finance',
            user: {
              name: 'Commissions',
              fallback: 'CM',
            },
            action: 'has pending payouts for',
            target: `${pendingComms.length} Staff Case(s)`,
            content: `Unpaid commission total: ${totalComm.toLocaleString()}`,
            timestamp: 'Payroll & Commissions',
            timeAgo: 'Action ready',
            isRead: false,
            primaryActionLabel: 'Settle Commission',
            primaryActionHref: '/finance',
            href: '/finance',
          });
        }
      }

      if (empR.ok) {
        const emps = await empR.json();
        for (const e of Array.isArray(emps) ? emps.slice(0, 60) : []) {
          hits.push({
            id: `emp-${e.id}`,
            kind: 'EMPLOYEE',
            title: `${e.fullName} (${e.employeeCode})`,
            sub: e.position || 'Employee Profile',
            href: `/directory?employeeId=${e.id}`,
          });
        }
      }

      if (expR.ok) {
        const exps = await expR.json();
        for (const ex of Array.isArray(exps) ? exps.slice(0, 5) : []) {
          hrAlerts.push({
            id: `al-exp-${ex.id}`,
            category: 'hr',
            user: {
              name: ex.fullName,
              fallback: makeInitials(ex.fullName),
            },
            action: 'contract expires within 30 days',
            target: ex.employeeCode,
            content: `${ex.position || 'Staff'} • Contract ending soon — review renewal.`,
            timestamp: 'HR Compliance',
            timeAgo: '30d alert',
            isRead: false,
            secondaryActionLabel: 'Directory',
            secondaryActionHref: '/directory',
            primaryActionLabel: 'Review Profile',
            primaryActionHref: `/directory?employeeId=${ex.id}`,
            href: `/directory?employeeId=${ex.id}`,
          });
        }
      }

      setRecords(hits);
      setRawAlerts([...financeAlerts.slice(0, 7), ...hrAlerts.slice(0, 5), ...opsAlerts.slice(0, 6)]);
    } catch {
      // ignore offline
    }
  };

  useEffect(() => {
    if (!ctx) return;
    loadLiveIndex();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.userId, ctx?.permissions?.length]);

  const allowedStaticPages = useMemo(() => {
    return STATIC_PAGES.filter((p) => {
      if (!p.resources || p.resources.length === 0) return true;
      if (!ctx) return false;
      return canAny(p.resources, p.action ?? PermissionAction.VIEW);
    });
  }, [ctx, canAny]);

  const filteredHits = useMemo(() => {
    const q = query.trim().toLowerCase();
    const all = [...allowedStaticPages, ...records];
    if (!q) return allowedStaticPages.slice(0, 7);
    return all
      .filter(
        (h) =>
          h.title.toLowerCase().includes(q) ||
          h.sub.toLowerCase().includes(q) ||
          h.kind.toLowerCase().includes(q),
      )
      .slice(0, 14);
  }, [query, records, allowedStaticPages]);

  const alerts = useMemo(
    () =>
      rawAlerts.map((a) => ({
        ...a,
        isRead: Boolean(readIds[a.id]),
      })),
    [rawAlerts, readIds],
  );

  const unreadCount = useMemo(
    () => alerts.filter((a) => !a.isRead).length,
    [alerts],
  );

  const markAllRead = () => {
    const next = { ...readIds };
    for (const a of rawAlerts) next[a.id] = true;
    setReadIds(next);
    try {
      localStorage.setItem('ff_read_notifications_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const markOneRead = (item: BusinessNotification) => {
    const next = { ...readIds, [item.id]: true };
    setReadIds(next);
    try {
      localStorage.setItem('ff_read_notifications_v1', JSON.stringify(next));
    } catch {
      // ignore
    }
    setBellOpen(false);
  };

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore
    }
    clearPermissionsCache();
    router.push('/login');
  };

  return (
    <>
      {/* Spotlight Search Trigger */}
      <button
        type="button"
        onClick={() => {
          setSearchOpen(true);
          loadLiveIndex();
        }}
        className="inline-flex h-8 items-center gap-2 rounded-xl border border-slate-200/90 bg-slate-50/90 px-2.5 text-xs text-slate-500 outline-none transition hover:border-[#E2136E]/40 hover:bg-white hover:text-slate-800 focus-visible:ring-2 focus-visible:ring-[#E2136E]/30"
      >
        <Search className="size-3.5 text-slate-400" />
        <span className="hidden sm:inline">{t.quickSearch}</span>
        <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-400 md:inline">
          Ctrl K
        </kbd>
      </button>

      {/* Live Notification Bell Popover */}
      <div ref={bellRef} className="relative mr-1">
        <button
          type="button"
          aria-label="Notifications"
          onClick={() => {
            setBellOpen((v) => !v);
            loadLiveIndex();
          }}
          className="relative inline-flex size-8 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 outline-none transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-[#E2136E]/30"
        >
          <Bell className="size-4" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#E2136E] px-1 text-[9px] font-extrabold text-white ring-2 ring-white">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {bellOpen && (
          <div className="fixed inset-x-3 top-14 z-50 sm:absolute sm:inset-x-auto sm:right-0 sm:top-10 sm:w-[440px]">
            <NotificationsMenu
              items={alerts}
              onMarkAllRead={markAllRead}
              onSelectItem={markOneRead}
              settingsHref="/admin-config"
            />
          </div>
        )}
      </div>

      {/* Real Sign Out Button */}
      <button
        type="button"
        onClick={handleLogout}
        title={t.signOut}
        className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-2.5 text-xs font-semibold text-slate-600 outline-none transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus-visible:ring-2 focus-visible:ring-[#E2136E]/30"
      >
        <LogOut className="size-3.5" />
        <span className="hidden lg:inline">{t.logOut}</span>
      </button>

      {/* Spotlight Search Modal */}
      {searchOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/45 px-4 pt-20 backdrop-blur-xs"
        >
          <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
              <Search className="size-4 text-[#E2136E]" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search client, phone, ID, invoice, staff, or page..."
                className="flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => setSearchOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="max-h-80 divide-y divide-slate-50 overflow-y-auto p-2">
              {filteredHits.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  No matching records found for &ldquo;{query}&rdquo;.
                </div>
              ) : (
                filteredHits.map((hit) => (
                  <button
                    key={hit.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      setQuery('');
                      router.push(hit.href);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-pink-50/60"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      {hit.kind === 'CUSTOMER' ? (
                        <Briefcase className="size-4 shrink-0 text-[#E2136E]" />
                      ) : hit.kind === 'CASE' ? (
                        <Plane className="size-4 shrink-0 text-[#2563eb]" />
                      ) : hit.kind === 'INVOICE' ? (
                        <FileSpreadsheet className="size-4 shrink-0 text-emerald-600" />
                      ) : hit.kind === 'EMPLOYEE' ? (
                        <Users className="size-4 shrink-0 text-purple-600" />
                      ) : (
                        <Search className="size-4 shrink-0 text-slate-400" />
                      )}
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-slate-900">
                          {hit.title}
                        </div>
                        <div className="truncate text-[11px] text-slate-500">
                          {hit.sub}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                      {hit.kind}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
