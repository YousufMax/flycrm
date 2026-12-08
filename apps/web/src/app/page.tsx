'use client';

import { useRouter } from 'next/navigation';
import AppDashboardShell, {
  DASHBOARD_NAV,
  DASHBOARD_ORDERS,
  sampleDashboardSeries,
} from '@/components/ui/app-dashboard-shell';

const ROUTE_MAP: Record<string, string> = {
  overview: '/',
  crm: '/crm',
  'travel-ops': '/travel-ops',
  finance: '/finance',
  reports: '/reports',
  documents: '/documents',
  onboarding: '/onboarding',
  directory: '/directory',
  employees: '/employees',
  'roles-permissions': '/roles-permissions',
  portals: '/portals',
  login: '/login',
};

export default function DashboardPage() {
  const router = useRouter();

  return (
    <div className="h-screen w-full">
      <AppDashboardShell
        workspace={{ name: 'Fly Foreign', plan: 'Enterprise ERP' }}
        user={{ name: 'Yousuf', email: 'yousuf91013@gmail.com' }}
        nav={DASHBOARD_NAV}
        defaultActive="overview"
        orders={DASHBOARD_ORDERS}
        getSeries={sampleDashboardSeries}
        currency="BDT"
        locale="en-US"
        theme="light"
        onNavigate={(id) => {
          const target = ROUTE_MAP[id];
          if (target && target !== '/') {
            router.push(target);
          }
        }}
      />
    </div>
  );
}
