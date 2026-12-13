'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Check, ClipboardCopy, Clock, TrendingUp } from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { AuthDocumentImage } from '@/components/ui/auth-document-viewer';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';

export interface EmployeePerformanceMetrics {
  overallScore: number;
  attendanceRate: number;
  targetCompletion: number;
  clientRating: string;
}

export interface EmployeeProfileCardProps {
  employeeName: string;
  employeeCode: string;
  dateOfBirth: string;
  branchCity: string;
  nidOrPassport: string;
  jobCategory: string;
  position: string;
  reportingManager: string;
  contractLevel: string;
  contractExpireDate: string;
  contractDuration: string;
  photoDocId?: string | null;
  performance: EmployeePerformanceMetrics;
  actionLabel?: string;
  onAction?: () => void;
  selectable?: boolean;
  selected?: boolean;
  onSelectChange?: () => void;
}

const InfoItem = ({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children?: React.ReactNode;
}) => (
  <div className="flex flex-col">
    <span className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
      {label}
    </span>
    <div className="mt-0.5 flex items-center gap-1.5">
      <span className="truncate text-[13.5px] font-semibold tracking-tight text-slate-900 tabular-nums">
        {value}
      </span>
      {children}
    </div>
  </div>
);

export const EmployeeProfileCard = ({
  employeeName,
  employeeCode,
  dateOfBirth,
  branchCity,
  nidOrPassport,
  jobCategory,
  position,
  reportingManager,
  contractLevel,
  contractExpireDate,
  contractDuration,
  photoDocId,
  performance,
  actionLabel = 'View Full Profile',
  onAction,
  selectable,
  selected,
  onSelectChange,
}: EmployeeProfileCardProps) => {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const initials = employeeName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      whileHover={{ y: -2, transition: { duration: 0.18 } }}
    >
      <Card
        className={`w-full overflow-hidden rounded-2xl border bg-white shadow-sm transition-all hover:shadow-lg hover:shadow-slate-200/70 ${
          selected ? 'border-[#E2136E] ring-2 ring-[#E2136E]/20' : 'border-slate-200/90'
        }`}
      >
        <CardHeader className="border-b border-slate-100 bg-slate-50/70 p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3.5">
              <Avatar className="h-14 w-14 shrink-0 border-2 border-white shadow-sm">
                <AuthDocumentImage
                  docId={photoDocId}
                  alt={employeeName}
                  className="h-full w-full object-cover"
                  fallback={<AvatarFallback className="text-sm">{initials}</AvatarFallback>}
                />
              </Avatar>
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-1.5 text-slate-500">
                  <Clock className="h-3.5 w-3.5 shrink-0 text-[#E2136E]" />
                  <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-slate-500">
                    Contract Expire
                  </span>
                </div>
                <p className="mt-0.5 truncate text-[14px] font-bold tracking-tight text-slate-900 tabular-nums">
                  {contractExpireDate}{' '}
                  <span className="text-xs font-medium text-slate-500">({contractDuration})</span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <span className="inline-flex items-center rounded-full border border-[#E2136E]/20 bg-[#E2136E]/10 px-2.5 py-1 text-[10.5px] font-bold tracking-wide text-[#E2136E]">
                {contractLevel.replace(/_/g, ' ')}
              </span>
              {selectable && (
                <button
                  type="button"
                  onClick={onSelectChange}
                  aria-label={`Select ${employeeName}`}
                  className={`flex h-5 w-5 items-center justify-center rounded-md border transition ${
                    selected
                      ? 'border-[#E2136E] bg-[#E2136E] text-white shadow-sm'
                      : 'border-slate-300 bg-white text-transparent hover:border-[#E2136E]/60'
                  }`}
                >
                  <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                </button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5 p-6">
          <div className="grid grid-cols-2 gap-x-4 gap-y-5">
            <InfoItem label="Employee Name" value={employeeName} />
            <InfoItem label="Joining Date" value={dateOfBirth} />
            <InfoItem label="Branch" value={branchCity} />
            <InfoItem label="Verification" value={nidOrPassport} />
            <InfoItem label="Employee ID" value={employeeCode}>
              <button
                type="button"
                onClick={() => handleCopy(employeeCode)}
                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-slate-400 transition hover:bg-slate-100 hover:text-[#E2136E]"
                title="Copy Employee ID"
              >
                {copied ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <ClipboardCopy className="h-3.5 w-3.5" />
                )}
              </button>
            </InfoItem>
            <InfoItem label="Position" value={position} />
          </div>

          <div className="space-y-3 border-t border-slate-100 pt-4">
            <div className="grid grid-cols-2 gap-x-4">
              <InfoItem label="Department / Category" value={jobCategory.replace(/_/g, ' ')} />
              <InfoItem label="Reporting Manager" value={reportingManager} />
            </div>

            {/* Clean Branded Performance Strip */}
            <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <TrendingUp className="h-3.5 w-3.5 text-[#E2136E]" />
                  Performance
                </span>
                <span className="font-bold text-[#E2136E] tabular-nums">
                  {performance.overallScore}% • {performance.clientRating}
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  style={{ width: `${performance.overallScore}%` }}
                  className="h-full rounded-full bg-[#E2136E]"
                />
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] font-medium text-slate-500 tabular-nums">
                <span>Attendance: {performance.attendanceRate}%</span>
                <span>Target KPI: {performance.targetCompletion}%</span>
              </div>
            </div>
          </div>
        </CardContent>

        {onAction && (
          <CardFooter className="border-t border-slate-100 bg-slate-50/70 p-5">
            <button
              type="button"
              onClick={onAction}
              className="btn-zoom w-full rounded-xl bg-[#E2136E] py-2.5 text-xs font-semibold tracking-wide text-white shadow-sm shadow-[#E2136E]/20 hover:bg-[#c81061]"
            >
              {actionLabel}
            </button>
          </CardFooter>
        )}
      </Card>
    </motion.div>
  );
};
