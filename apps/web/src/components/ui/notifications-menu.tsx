'use client';

import React from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Bell,
  CheckCheck,
  Download,
  FileText,
  Settings,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type BusinessNotificationCategory = 'finance' | 'operations' | 'hr';

export interface BusinessNotification {
  id: string;
  category: BusinessNotificationCategory;
  user: {
    name: string;
    avatar?: string;
    fallback: string;
  };
  action: string;
  target?: string;
  content?: string;
  timestamp: string;
  timeAgo: string;
  isRead: boolean;
  href?: string;
  secondaryActionLabel?: string;
  secondaryActionHref?: string;
  primaryActionLabel?: string;
  primaryActionHref?: string;
  file?: {
    name: string;
    size: string;
    type: string;
    href?: string;
  };
}

const DEFAULT_BUSINESS_NOTIFICATIONS: BusinessNotification[] = [
  {
    id: 'demo-inv-1',
    category: 'finance',
    user: {
      name: 'Demo Customer 827702',
      fallback: 'DC',
    },
    action: 'has partial balance on',
    target: 'FF-INV-2026-04FADF',
    content: 'Paid ৳5,000 • Remaining due ৳9,000 (Singapore Tourist Visa)',
    timestamp: 'Today • Billing Desk',
    timeAgo: 'Just now',
    isRead: false,
    file: {
      name: 'FF-INV-2026-04FADF.pdf',
      size: 'QR Verified',
      type: 'PDF',
      href: '/finance',
    },
    href: '/finance',
  },
  {
    id: 'demo-hr-1',
    category: 'hr',
    user: {
      name: 'Saiful Mollah',
      fallback: 'SM',
    },
    action: 'contract expires soon in',
    target: 'Dhaka Head Office',
    content: 'Level 1 employment contract due for renewal review.',
    timestamp: 'HR Compliance',
    timeAgo: '30d window',
    isRead: false,
    secondaryActionLabel: 'View Staff',
    secondaryActionHref: '/employees',
    primaryActionLabel: 'Review Contract',
    primaryActionHref: '/employees',
    href: '/employees',
  },
  {
    id: 'demo-ops-1',
    category: 'operations',
    user: {
      name: 'Visa Operations',
      fallback: 'VO',
    },
    action: 'queued file update for',
    target: 'FF-APP-FEB551',
    content: 'Singapore Tourist Visa application active in processing pipeline.',
    timestamp: 'Travel Ops',
    timeAgo: 'Active',
    isRead: true,
    href: '/travel-ops',
  },
];

function NotificationItem({
  notification,
  onSelect,
}: {
  notification: BusinessNotification;
  onSelect?: (n: BusinessNotification) => void;
}) {
  return (
    <div className="w-full py-3.5 first:pt-0 last:pb-0">
      <div className="flex gap-3">
        <Avatar className="size-10 border border-slate-200/80">
          {notification.user.avatar && (
            <AvatarImage
              src={notification.user.avatar}
              alt={`${notification.user.name} avatar`}
              className="object-cover"
            />
          )}
          <AvatarFallback className="bg-[#E2136E]/10 text-xs font-extrabold text-[#E2136E]">
            {notification.user.fallback}
          </AvatarFallback>
        </Avatar>

        <div className="flex min-w-0 flex-1 flex-col space-y-2">
          <div>
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs leading-snug text-slate-900">
                <span className="font-bold">{notification.user.name}</span>
                <span className="text-slate-500"> {notification.action} </span>
                {notification.target && (
                  <span className="font-bold text-slate-900">
                    {notification.target}
                  </span>
                )}
              </div>
              {!notification.isRead && (
                <span
                  aria-label="Unread"
                  className="mt-1 size-2 shrink-0 rounded-full bg-[#E2136E]"
                />
              )}
            </div>

            <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-slate-400">
              <span className="truncate">{notification.timestamp}</span>
              <span className="shrink-0 tabular-nums">
                {notification.timeAgo}
              </span>
            </div>
          </div>

          {notification.content && (
            <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-700">
              {notification.content}
            </div>
          )}

          {notification.file && (
            <Link
              href={notification.file.href || notification.href || '/finance'}
              prefetch={false}
              onClick={() => onSelect?.(notification)}
              className="flex items-center gap-2.5 rounded-xl border border-slate-200/80 bg-slate-50/70 p-2 transition hover:border-[#E2136E]/40 hover:bg-pink-50/30"
            >
              <div className="flex size-9 shrink-0 flex-col items-center justify-center rounded-lg border border-slate-200 bg-white text-[#E2136E]">
                <FileText className="size-4" />
                <span className="text-[8px] font-extrabold leading-none">
                  {notification.file.type}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-slate-900">
                  {notification.file.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  {notification.file.type} • {notification.file.size}
                </div>
              </div>
              <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-[#E2136E]">
                <Download className="size-3.5" />
              </span>
            </Link>
          )}

          {(notification.primaryActionLabel || notification.secondaryActionLabel) && (
            <div className="flex flex-wrap gap-2 pt-0.5">
              {notification.secondaryActionLabel &&
                notification.secondaryActionHref && (
                  <Link
                    href={notification.secondaryActionHref}
                    prefetch={false}
                    onClick={() => onSelect?.(notification)}
                  >
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 rounded-lg border-slate-200 bg-white px-2.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {notification.secondaryActionLabel}
                    </Button>
                  </Link>
                )}
              {notification.primaryActionLabel &&
                notification.primaryActionHref && (
                  <Link
                    href={notification.primaryActionHref}
                    prefetch={false}
                    onClick={() => onSelect?.(notification)}
                  >
                    <Button
                      size="sm"
                      className="h-7 rounded-lg bg-[#E2136E] px-2.5 text-[11px] font-semibold text-white hover:bg-[#c8105f]"
                    >
                      {notification.primaryActionLabel}
                      <ArrowUpRight className="ml-1 size-3" />
                    </Button>
                  </Link>
                )}
            </div>
          )}

          {notification.href &&
            !notification.primaryActionLabel &&
            !notification.file && (
              <div>
                <Link
                  href={notification.href}
                  prefetch={false}
                  onClick={() => onSelect?.(notification)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#E2136E] hover:underline"
                >
                  Open record <ArrowUpRight className="size-3" />
                </Link>
              </div>
            )}
        </div>
      </div>
    </div>
  );
}

export function NotificationsMenu({
  items = DEFAULT_BUSINESS_NOTIFICATIONS,
  onMarkAllRead,
  onSelectItem,
  settingsHref = '/admin-config',
  className = '',
}: {
  items?: BusinessNotification[];
  onMarkAllRead?: () => void;
  onSelectItem?: (item: BusinessNotification) => void;
  settingsHref?: string;
  className?: string;
}) {
  const [activeTab, setActiveTab] = React.useState<string>('all');

  const financeCount = items.filter((n) => n.category === 'finance').length;
  const opsHrCount = items.filter(
    (n) => n.category === 'operations' || n.category === 'hr',
  ).length;

  const filtered = React.useMemo(() => {
    switch (activeTab) {
      case 'finance':
        return items.filter((n) => n.category === 'finance');
      case 'ops_hr':
        return items.filter(
          (n) => n.category === 'operations' || n.category === 'hr',
        );
      default:
        return items;
    }
  }, [activeTab, items]);

  return (
    <Card
      className={`flex w-full max-w-[460px] flex-col gap-4 rounded-2xl border-slate-200 bg-white p-4 shadow-xl sm:p-5 ${className}`}
    >
      <CardHeader className="p-0">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold tracking-tight text-slate-900">
              Fly Foreign Notifications
            </h3>
            <p className="text-[11px] text-slate-500">
              Invoices, visa milestones &amp; HR compliance alerts
            </p>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              title="Mark all as read"
              aria-label="Mark all as read"
              onClick={onMarkAllRead}
              className="size-8 rounded-lg text-slate-500 hover:bg-pink-50 hover:text-[#E2136E]"
            >
              <CheckCheck className="size-4" />
            </Button>
            <Link href={settingsHref} prefetch={false} title="Alert settings">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Notification settings"
                className="size-8 rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <Settings className="size-4" />
              </Button>
            </Link>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="mt-3 w-full flex-col justify-start"
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="all" className="gap-1.5">
              <span>View all</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {items.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="finance" className="gap-1.5">
              <span>Finance</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {financeCount}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="ops_hr" className="gap-1.5">
              <span>Ops &amp; HR</span>
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                {opsHrCount}
              </Badge>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </CardHeader>

      <CardContent className="max-h-[400px] overflow-y-auto p-0 pr-1">
        <div className="divide-y divide-dashed divide-slate-200">
          {filtered.length > 0 ? (
            filtered.map((notification) => (
              <NotificationItem
                key={notification.id}
                notification={notification}
                onSelect={onSelectItem}
              />
            ))
          ) : (
            <div className="flex flex-col items-center justify-center space-y-2 py-10 text-center">
              <div className="rounded-full bg-slate-100 p-3.5">
                <Bell className="size-5 text-slate-400" />
              </div>
              <p className="text-xs font-semibold text-slate-500">
                All clear in this category.
              </p>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export const Component = NotificationsMenu;
