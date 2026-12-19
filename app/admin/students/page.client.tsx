'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle, BarChart3, BadgeCheck, BookOpen, Calendar, Check,
  ChevronDown, ChevronLeft, ChevronRight,
  DollarSign, Eye, Grid3X3, Hash, KeyRound, Lock, List,
  Mail, MapPin, MessageSquare, MoreVertical, Pencil,
  Phone, School, Search, SlidersHorizontal, Trash2,
  TrendingUp, User, UserCheck, UserPlus, Users, X
} from 'lucide-react';
import { KpiCard } from '@/components/ui';
import {
  type WhatsAppClientType,
  getStoredWhatsAppClientType,
  setStoredWhatsAppClientType,
  openWhatsAppDirect,
} from '@/lib/whatsapp-client';

export type ClassItem = { id: string; name: string; section: string };
export type StudentItem = {
  id: string;
  admissionNo: string;
  createdAt?: string | Date | null;
  dateOfBirth?: string | Date | null;
  joinDate?: string | Date | null;
  currentAddress?: string | null;
  emergencyContact?: string | null;
  guardianPhone?: string | null;
  guardianEmail?: string | null;
  fatherName?: string | null;
  aadharNo?: string | null;
  gender?: string | null;
  whatsApp?: string | null;
  schoolName?: string | null;
  rollNumber?: string | null;
  classId?: string | null;
  extraClassIds?: string[];
  attendancePercentage?: number;
  feeStatus?: 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE';
  lastActivityAt?: string | Date | null;
  attendance?: Array<{ status: 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED'; date: string | Date }>;
  leaveDate?: string | Date | null;
  leaveReason?: string | null;
  rejoinDate?: string | Date | null;
  statusRemarks?: string | null;
  user: { id: string; fullName: string; email: string; phone?: string | null; isActive?: boolean };
  class?: { id: string; name: string; section: string } | null;
  fees?: Array<{
    id?: string;
    title: string;
    amount: string;
    discount: string;
    dueDate: string | Date;
    feeCategory?: string | null;
    feeType?: string | null;
    fromDate?: string | Date | null;
    toDate?: string | Date | null;
    partialFeeSupported?: boolean;
    collectOnMonthStart?: boolean;
    status?: 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE';
    updatedAt?: string | Date;
    totalPaid?: string;
    remaining?: string;
    month?: string;
  }>;
};

type RawStudentFee = {
  id?: string;
  title: string;
  amount: string;
  discount: string;
  dueDate: string | Date;
  feeCategory?: string | null;
  feeType?: string | null;
  fromDate?: string | Date | null;
  toDate?: string | Date | null;
  partialFeeSupported?: boolean;
  collectOnMonthStart?: boolean;
  status?: 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE' | 'PENDING';
  updatedAt?: string | Date;
  totalPaid?: string;
  remaining?: string;
  month?: string;
};

type RawStudentItem = Omit<StudentItem, 'feeStatus' | 'fees'> & {
  feeStatus?: 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE' | 'PENDING';
  fees?: RawStudentFee[];
};

type EditFormState = {
  id: string;
  // Student info
  fullName: string; fatherName: string; dateOfBirth: string;
  aadharNo: string; gender: 'MALE' | 'FEMALE' | '';
  // Contact
  whatsappCode: string; whatsappNumber: string; phone: string;
  email: string; currentAddress: string;
  // Institute
  schoolName: string; rollNumber: string; classId: string; extraClassIds: string[]; joinDate: string;
  // Security
  password: string;
  // Fee config
  feeCategory: string; feeType: string; feeTitle: string;
  fromDate: string; toDate: string; feeAmount: string;
  feeDiscount: string; feeDueDate: string;
  partialFeeSupported: boolean; collectOnMonthStart: boolean;
};

type StatusFilter = 'all' | 'active' | 'inactive' | 'pending';

const BASE_PAGE_SIZE = 25;
const getAppLoginUrl = () => {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/login`;
  }
  return `${process.env.NEXT_PUBLIC_APP_URL ?? 'https://schools-two.vercel.app'}/login`;
};
const SESSION_EXPIRED_MESSAGE = 'Your session has expired. Please log in again as administrator.';

const emptyEditForm: EditFormState = {
  id: '', fullName: '', fatherName: '', dateOfBirth: '', aadharNo: '', gender: '',
  whatsappCode: '+92', whatsappNumber: '', phone: '', email: '', currentAddress: '',
  schoolName: '', rollNumber: '', classId: '', extraClassIds: [], joinDate: '',
  password: '',
  feeCategory: '', feeType: '', feeTitle: 'Monthly Tuition Fee',
  fromDate: '', toDate: '', feeAmount: '', feeDiscount: '0',
  feeDueDate: '', partialFeeSupported: false, collectOnMonthStart: false,
};

const COUNTRY_CODES = [
  { code: '+92', label: 'PK' }, { code: '+880', label: 'BD' }, { code: '+91', label: 'IN' },
  { code: '+971', label: 'AE' }, { code: '+1', label: 'US/CA' }, { code: '+44', label: 'GB' },
  { code: '+966', label: 'SA' }, { code: '+20', label: 'EG' }, { code: '+974', label: 'QA' },
  { code: '+965', label: 'KW' }, { code: '+968', label: 'OM' }, { code: '+973', label: 'BH' },
  { code: '+60', label: 'MY' }, { code: '+62', label: 'ID' }, { code: '+94', label: 'LK' },
  { code: '+977', label: 'NP' }, { code: '+93', label: 'AF' },
];
const FEE_CATEGORIES = ['Monthly','Quarterly','Semi-Annual','Annual','One-time','Admission','Exam'];
const FEE_TYPES = ['Tuition Fee','Transport Fee','Exam Fee','Activity Fee','Library Fee','Hostel Fee','Other'];
const STATUS_FILTERS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Closed / Inactive' },
  { value: 'pending', label: 'Fee Pending' },
];

function parseWhatsApp(raw: string | null | undefined): { code: string; number: string } {
  if (!raw) return { code: '+92', number: '' };
  const codes = COUNTRY_CODES.map((item) => item.code).sort((a, b) => b.length - a.length);
  for (const code of codes) {
    if (raw.startsWith(code)) return { code, number: raw.slice(code.length) };
  }
  return { code: '+92', number: raw };
}

function normalizeWhatsAppNumber(raw?: string | null) {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (trimmed.startsWith('+')) {
    const digits = trimmed.replace(/\D/g, '');
    return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
  }

  let digits = trimmed.replace(/\D/g, '');
  while (digits.startsWith('00')) digits = digits.slice(2);

  if (digits.startsWith('92')) {
    digits = digits.slice(2);
    if (digits.startsWith('0')) digits = digits.slice(1);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }

  if (digits.length === 11 && digits.startsWith('03')) {
    digits = digits.slice(1);
  }

  if (digits.length === 10 && digits.startsWith('3')) {
    return `+92${digits}`;
  }

  return digits.length >= 8 && digits.length <= 15 ? `+${digits}` : null;
}

function feeBadgeClass(status: string) {
  if (status === 'PAID') return 'bg-[#dcfce7] text-[#15803d]';
  if (status === 'OVERDUE') return 'bg-[#fee2e2] text-[#b91c1c]';
  return 'bg-[#fff7ed] text-[#b45309]';
}

function formatPkr(value: number) {
  return new Intl.NumberFormat('en-PK', { style: 'currency', currency: 'PKR', maximumFractionDigits: 0 }).format(value);
}

function toCanonicalFeeStatus(status?: string | null): 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE' {
  if (status === 'PAID') return 'PAID';
  if (status === 'PARTIAL') return 'PARTIAL';
  return 'UNPAID';
}

function deriveFeeStatus(params: {
  status?: string | null;
  dueDate?: string | Date | null;
  totalAmount: number;
  totalPaid: number;
}): 'PAID' | 'UNPAID' | 'PARTIAL' | 'OVERDUE' {
  const remaining = Math.max(params.totalAmount - params.totalPaid, 0);
  if (remaining <= 0 && params.totalAmount > 0) return 'PAID';
  if (params.totalPaid > 0) return 'PARTIAL';

  return toCanonicalFeeStatus(params.status);
}

function initials(name: string) {
  return name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('');
}

function safeDate(value: string | Date | null | undefined) {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatLastActivity(value: string | Date | null | undefined) {
  const date = safeDate(value);
  if (!date) return '—';
  const diff = Date.now() - date.getTime();
  if (diff < 60_000) return 'Just now';
  if (diff < 3_600_000) return `${Math.max(1, Math.floor(diff / 60_000))}m ago`;
  if (diff < 86_400_000) return `${Math.max(1, Math.floor(diff / 3_600_000))}h ago`;
  if (diff < 604_800_000) return `${Math.max(1, Math.floor(diff / 86_400_000))}d ago`;
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}


function attendanceBarColor(pct: number) {
  if (pct >= 75) return '#16a34a';
  if (pct >= 50) return '#f59e0b';
  return '#ef4444';
}

function normalizeStudentsData(value: unknown): StudentItem[] {
  if (!Array.isArray(value)) return [];
  return value.map((raw) => {
    const s = raw as RawStudentItem;
    const att = Array.isArray(s.attendance) ? s.attendance : [];
    const normalizedFees = Array.isArray(s.fees)
      ? s.fees.map((fee) => {
          const amount = Number(fee.amount ?? 0);
          const discount = Number(fee.discount ?? 0);
          const totalAmount = Math.max(amount - discount, 0);
          const totalPaid = Number(fee.totalPaid ?? 0);
          const remaining = Math.max(totalAmount - totalPaid, 0);
          const dueDateObj = safeDate(fee.dueDate);
          const status = deriveFeeStatus({
            status: fee.status,
            dueDate: fee.dueDate,
            totalAmount,
            totalPaid
          });
          return {
            ...fee,
            status,
            totalPaid: totalPaid.toString(),
            remaining: remaining.toString(),
            month: fee.month ?? (dueDateObj ? dueDateObj.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : ''),
          };
        })
      : [];
    const present = att.filter((r) => r.status === 'PRESENT').length;
    const attendancePercentage = typeof s.attendancePercentage === 'number'
      ? s.attendancePercentage
      : att.length ? Math.round((present / att.length) * 100) : 0;
    const hasOverdue = normalizedFees.some((f) => f.status === 'OVERDUE');
    const hasPending = normalizedFees.some((f) => f.status === 'UNPAID' || f.status === 'PARTIAL');
    const canonicalFeeStatus: StudentItem['feeStatus'] = hasOverdue
      ? 'OVERDUE'
      : hasPending
        ? 'UNPAID'
        : normalizedFees.length > 0
          ? 'PAID'
          : toCanonicalFeeStatus(s.feeStatus);
    return {
      ...s,
      whatsApp: normalizeWhatsAppNumber(s.whatsApp) ?? normalizeWhatsAppNumber(s.guardianPhone) ?? null,
      guardianPhone: normalizeWhatsAppNumber(s.guardianPhone) ?? null,
      user: { ...s.user, isActive: s.user?.isActive ?? true },
      fees: normalizedFees,
      attendancePercentage,
      feeStatus: canonicalFeeStatus,
      lastActivityAt: s.lastActivityAt ?? att[0]?.date ?? normalizedFees[0]?.updatedAt ?? null
    };
  }).sort((a, b) => (a.user?.fullName || '').localeCompare(b.user?.fullName || ''));
}

function isUnauthorizedResponse(res: Response) {
  return res.status === 401;
}

function redirectToAdminLogin() {
  if (typeof window === 'undefined') return;
  window.setTimeout(() => {
    window.location.href = '/login/admin';
  }, 700);
}







/* ─────────────────────────────────────────────────────────────────────────
   StudentActionMenu — self-contained dropdown with keyboard navigation
───────────────────────────────────────────────────────────────────────── */
function StudentActionMenu({
  student,
  onEdit,
  onShare,
  canShare,
  onRemoveClick,
  onMessage,
  onViewAttendance,
  onViewFees,
  onViewProgress,
}: {
  student: StudentItem;
  onEdit: () => void;
  onShare: () => void;
  canShare: boolean;
  onRemoveClick: () => void;
  onMessage?: () => void;
  onViewAttendance?: () => void;
  onViewFees?: () => void;
  onViewProgress?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(-1);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLAnchorElement | HTMLButtonElement | null>>([]);

  type NavItem =
    | { kind: 'link'; label: string; icon: React.ComponentType<{ className?: string }>; href: string; danger?: false }
    | { kind: 'btn';  label: string; icon: React.ComponentType<{ className?: string }>; onClick: () => void; danger?: boolean; divider?: boolean; disabled?: boolean };

  const items: NavItem[] = [
    { kind: 'link', label: 'View Profile',       icon: Eye,      href: `/admin/students/${student.id}` },
    { kind: 'btn',  label: 'Edit Student',        icon: Pencil,   onClick: onEdit },
    { kind: 'btn',  label: 'Send Message',        icon: MessageSquare, onClick: onMessage || (() => {}) },
    { kind: 'btn',  label: 'View Attendance',     icon: Calendar,   onClick: onViewAttendance || (() => {}) },
    { kind: 'btn',  label: 'View Fees',           icon: DollarSign, onClick: onViewFees || (() => {}) },
    { kind: 'btn',  label: 'View Progress',       icon: BarChart3,  onClick: onViewProgress || (() => {}) },
    { kind: 'btn',  label: canShare ? 'Share Credentials' : 'No WhatsApp number', icon: KeyRound, onClick: onShare, disabled: !canShare },
    { kind: 'btn',  label: 'Remove Student',      icon: Trash2,   onClick: onRemoveClick, danger: true, divider: true },
  ];

  const close = () => {
    setOpen(false);
    setFocusedIndex(-1);
    buttonRef.current?.focus();
  };

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        buttonRef.current && !buttonRef.current.contains(e.target as Node)
      ) close();
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // ESC key
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [open]);

  // Focus item when index changes
  useEffect(() => {
    if (open && focusedIndex >= 0) itemRefs.current[focusedIndex]?.focus();
  }, [focusedIndex, open]);

  const handleButtonKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setFocusedIndex(0);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(true);
      setFocusedIndex(items.length - 1);
    }
  };

  const handleItemKeyDown = (e: React.KeyboardEvent, idx: number) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setFocusedIndex((idx + 1) % items.length); }
    else if (e.key === 'ArrowUp')  { e.preventDefault(); setFocusedIndex(idx === 0 ? items.length - 1 : idx - 1); }
    else if (e.key === 'Escape')  close();
  };

  const itemClass = (danger?: boolean, disabled?: boolean) =>
    `flex h-[42px] w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium outline-none transition-colors focus:ring-2 ${
      disabled
        ? 'cursor-not-allowed text-[#9ca3af] opacity-70'
        :
      danger
        ? 'text-[#ef4444] hover:bg-[#fef2f2] focus:bg-[#fef2f2] focus:ring-[#ef4444]/20'
        : 'text-[#1a1c2e] hover:bg-[#f8fafc] focus:bg-[#f8fafc] focus:ring-[#16a34a]/20'
    }`;

  return (
    <div className="relative" ref={menuRef} onClick={(e) => e.stopPropagation()}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        aria-label="Student actions"
        onClick={() => { setOpen((p) => !p); setFocusedIndex(-1); }}
        onKeyDown={handleButtonKeyDown}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-[#9ca3af] outline-none transition hover:bg-[#f3f4f5] hover:text-[#374151] focus:ring-2 focus:ring-[#16a34a]/30"
      >
        <MoreVertical className="h-4 w-4" />
      </button>

      {open ? (
        <div
          ref={menuRef}
          role="menu"
          aria-orientation="vertical"
          className="animate-dropdown absolute right-0 top-10 z-40 w-[220px] overflow-hidden rounded-[14px] border border-[#e5e7eb] bg-white shadow-[0_8px_30px_rgba(0,0,0,0.12),0_2px_8px_rgba(0,0,0,0.06)]"
        >
          <div className="p-1.5">
            {items.map((item, i) => {
              const Icon = item.icon;
              return (
                <div key={item.label}>
                  {item.kind === 'btn' && item.divider ? (
                    <div className="mx-2 my-1.5 border-t border-[#f1f5f9]" />
                  ) : null}

                  {item.kind === 'link' ? (
                    <Link
                      href={item.href}
                      role="menuitem"
                      ref={(el) => { itemRefs.current[i] = el; }}
                      onKeyDown={(e) => handleItemKeyDown(e, i)}
                      onClick={close}
                      className={itemClass(false)}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-[#9ca3af]" />
                      {item.label}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      aria-disabled={item.disabled || undefined}
                      ref={(el) => { itemRefs.current[i] = el; }}
                      onKeyDown={(e) => handleItemKeyDown(e, i)}
                      onClick={() => {
                        if (item.disabled) return;
                        item.onClick();
                        close();
                      }}
                      className={itemClass(item.danger, item.disabled)}
                    >
                      <Icon className={`h-4 w-4 shrink-0 ${item.danger ? 'text-[#ef4444]' : 'text-[#9ca3af]'}`} />
                      {item.label}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   RemoveConfirmModal
───────────────────────────────────────────────────────────────────────── */
function RemoveConfirmModal({
  student,
  onConfirm,
  onCancel,
}: {
  student: StudentItem;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onCancel}>
      <div
        className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-[0_20px_60px_rgba(0,0,0,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#fef2f2]">
            <Trash2 className="h-6 w-6 text-[#ef4444]" strokeWidth={1.75} />
          </div>
          <h3 className="mt-4 text-lg font-bold text-[#111827]">Remove Student?</h3>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6b7280]">
            This action will permanently remove{' '}
            <span className="font-semibold text-[#111827]">{student.user.fullName}</span>
            &apos;s record. This cannot be undone.
          </p>
        </div>
        <div className="flex gap-2 border-t border-[#f1f5f9] px-6 py-4">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-[#e5e7eb] py-2.5 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="flex-1 rounded-xl bg-[#ef4444] py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(239,68,68,0.25)] transition hover:bg-[#dc2626]"
          >
            Remove Student
          </button>
        </div>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   EmptyState
───────────────────────────────────────────────────────────────────────── */
function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="relative mb-6">
        <div className="flex h-28 w-28 items-center justify-center rounded-full bg-gradient-to-br from-[#f0fdf4] to-[#dcfce7] ring-8 ring-[#f0fdf4]">
          <BookOpen className="h-12 w-12 text-[#86efac]" strokeWidth={1.5} />
        </div>
        <div className="absolute -right-1 -top-1 flex h-9 w-9 items-center justify-center rounded-full border-4 border-white bg-[#fff7ed] text-base">
          🔍
        </div>
      </div>
      <h3 className="text-xl font-bold text-[#111827]">No students found</h3>
      <p className="mt-2 max-w-xs text-sm text-[#64748b]">
        Try adjusting search terms or filters. Or enroll a new student to get started.
      </p>
      <Link
        href="/admin/students/enroll"
        className="h-10 px-4 py-2.5 text-sm font-medium bg-[#1F5A5C] text-white hover:bg-[#174548] active:scale-[0.98] rounded-lg transition-all inline-flex items-center justify-center gap-2"
      >
        <UserPlus size={16} />
        Enroll Student
      </Link>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Edit modal helpers
───────────────────────────────────────────────────────────────────────── */
const eInputCls = (err?: boolean) =>
  `h-11 w-full rounded-xl border-none px-4 text-sm text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition-all ${
    err ? 'bg-[#fef2f2] ring-2 ring-[#ef4444]/30' : 'bg-[#f1f5f9] focus:ring-2 focus:ring-[#16a34a]/25 focus:bg-white'
  }`;

const eLabelCls = 'mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#475569]';

function EditToggle({ checked, onChange }: { checked: boolean; onChange: () => void }) {
  return (
    <button
      type="button"
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
        checked ? 'bg-[#16a34a]' : 'bg-[#e2e8f0]'
      }`}
      aria-pressed={checked}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md ring-0 transition duration-200 ${
        checked ? 'translate-x-5' : 'translate-x-0'
      }`} />
    </button>
  );
}

function EField({
  label, icon: Icon, children, className = '', err,
}: {
  label: string; icon?: React.ComponentType<{ className?: string }>;
  children: React.ReactNode; className?: string; err?: string;
}) {
  return (
    <div className={className}>
      <label className={eLabelCls}>{label}</label>
      {Icon ? (
        <div className="relative">
          <Icon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
          <div className="[&_input]:pl-9 [&_select]:pl-9 [&_textarea]:pl-9">{children}</div>
        </div>
      ) : children}
      {err ? <p className="mt-1 text-xs text-[#ef4444]">⚠ {err}</p> : null}
    </div>
  );
}

function EditClassDropdown({ classes, value, onChange }: {
  classes: ClassItem[]; value: string; onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const filtered = useMemo(() => {
    if (!q) return classes;
    const lq = q.toLowerCase();
    return classes.filter(c => `${c.name} ${c.section}`.toLowerCase().includes(lq));
  }, [classes, q]);
  const selected = classes.find(c => c.id === value);

  useEffect(() => {
    if (!open) return;
    const fn = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', fn);
    return () => document.removeEventListener('mousedown', fn);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen(v => !v)}
        className={`flex h-11 w-full items-center justify-between rounded-xl border-none px-4 text-sm transition-all ${
          open ? 'bg-white ring-2 ring-[#16a34a]/25' : 'bg-[#f1f5f9] hover:bg-[#e8edf5]'
        }`}
      >
        <span className={selected ? 'text-[#0f172a]' : 'text-[#94a3b8]'}>
          {selected ? `${selected.name} – ${selected.section}` : 'Select class'}
        </span>
        <ChevronDown className={`h-4 w-4 text-[#94a3b8] transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="absolute left-0 right-0 top-12 z-[60] rounded-xl border border-[#e2e8f0] bg-white shadow-[0_8px_32px_rgba(0,0,0,0.12)]">
          <div className="border-b border-[#f1f5f9] p-2">
            <div className="flex items-center gap-2 rounded-lg bg-[#f1f5f9] px-3 py-2">
              <Search className="h-3.5 w-3.5 shrink-0 text-[#94a3b8]" />
              <input autoFocus value={q} onChange={e => setQ(e.target.value)}
                placeholder="Search class…"
                className="w-full bg-transparent text-xs text-[#0f172a] outline-none placeholder:text-[#94a3b8]"
              />
            </div>
          </div>
          <div className="max-h-48 overflow-y-auto py-1">
            {filtered.length === 0
              ? <p className="px-4 py-3 text-xs text-[#94a3b8]">No classes found</p>
              : filtered.map(c => (
                <button key={c.id} type="button"
                  onClick={() => { onChange(c.id); setOpen(false); setQ(''); }}
                  className={`w-full px-4 py-2.5 text-left text-sm transition-colors hover:bg-[#f0fdf4] ${
                    value === c.id ? 'bg-[#f0fdf4] font-semibold text-[#16a34a]' : 'text-[#374151]'
                  }`}
                >
                  {c.name} – {c.section}
                </button>
              ))
            }
          </div>
        </div>
      )}
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   ShareCredentialsModal
───────────────────────────────────────────────────────────────────────── */
function ShareCredentialsModal({
  student,
  onCancel,
}: {
  student: StudentItem;
  onCancel: () => void;
}) {
  const defaultInitialPwd = student.user?.fullName
    ? `${student.user.fullName.trim().split(/\s+/)[0]}@123`
    : 'Pass@123';
  const [password, setPassword] = useState(defaultInitialPwd);
  const [showPwd, setShowPwd] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [appType, setAppType] = useState<WhatsAppClientType>('regular');
  const [sentSuccess, setSentSuccess] = useState(false);
  const shareTarget = (student.whatsApp?.trim() || student.guardianPhone?.trim() || '').trim();

  useEffect(() => {
    setAppType(getStoredWhatsAppClientType());
  }, []);

  const handleSelectAppType = (type: WhatsAppClientType) => {
    setAppType(type);
    setStoredWhatsAppClientType(type);
  };

  const handleShare = async () => {
    if (!shareTarget) {
      setError('No WhatsApp number');
      return;
    }

    if (!password || password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    // On mobile devices, avoid opening about:blank popup because mobile browsers block it or leave a blank tab
    const isMobile = typeof navigator !== 'undefined' && /android|iphone|ipad|ipod/i.test(navigator.userAgent);
    const popup = isMobile ? null : window.open('about:blank', '_blank', 'noopener,noreferrer');

    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/students', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: student.id, shareCredentials: true, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (isUnauthorizedResponse(res)) {
        if (popup && !popup.closed) popup.close();
        setError(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) {
        if (popup && !popup.closed) popup.close();
        setError(data?.error ?? 'Failed to fetch credentials');
        return;
      }

      const creds = data?.credentials;
      if (!creds) {
        if (popup && !popup.closed) popup.close();
        setError('Credentials not returned from server');
        return;
      }

      const msg =
        `Your online profile successfully generated on\n` +
        `Manarah Institute\n\n` +
        `Here is your app link\n\n` +
        `ANDROID:\n${getAppLoginUrl()}\n\n` +
        `Here is your Institute gmail\n\n` +
        `${creds.email}\n\n` +
        `Here is your password\n\n` +
        `${creds.password}`;

      openWhatsAppDirect({
        phone: shareTarget,
        message: msg,
        clientType: appType,
        popupWindow: popup,
      });

      setSentSuccess(true);
    } catch {
      if (popup && !popup.closed) popup.close();
      setError('Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 sm:p-4"
      onClick={onCancel}
    >
      <div
        className="w-full sm:max-w-sm max-h-[92vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-white shadow-[0_-4px_40px_rgba(0,0,0,0.15)] sm:shadow-[0_20px_60px_rgba(0,0,0,0.18)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle — mobile only */}
        <div className="flex justify-center pt-3 pb-1 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-[#e2e8f0]" />
        </div>

        {/* Header */}
        <div className="flex items-center gap-3 border-b border-[#f1f5f9] px-5 py-4">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#f0fdf4]">
            <MessageSquare className="h-5 w-5 text-[#16a34a]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <p className="font-semibold leading-tight text-[#0f172a]">Share Credentials</p>
            <p className="truncate text-xs text-[#94a3b8]">
              {appType === 'business' ? 'via WhatsApp Business' : 'via WhatsApp'}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[#94a3b8] transition hover:bg-[#f1f5f9] hover:text-[#374151]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sentSuccess ? (
          <div className="p-6 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#f0fdf4] text-[#16a34a]">
              <Check className="h-7 w-7 stroke-[2.5]" />
            </div>
            <div>
              <h3 className="font-bold text-lg text-[#0f172a]">Credentials Saved & Sent!</h3>
              <p className="mt-1 text-xs text-[#64748b]">
                {appType === 'business' ? 'WhatsApp Business' : 'WhatsApp'} has been launched for {student.user.fullName}.
              </p>
            </div>
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  openWhatsAppDirect({
                    phone: shareTarget,
                    message: `Your online profile successfully generated on\nManarah Institute\n\nHere is your app link\n\nANDROID:\n${getAppLoginUrl()}\n\nHere is your Institute gmail\n\n${student.user.email}\n\nHere is your password\n\n${password}`,
                    clientType: appType,
                  });
                }}
                className={`flex items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold text-white shadow-md active:scale-[0.98] ${
                  appType === 'business' ? 'bg-[#1F5A5C] hover:bg-[#2D7578]' : 'bg-[#16a34a] hover:bg-[#15803d]'
                }`}
              >
                <MessageSquare className="h-4 w-4" />
                <span>Re-open {appType === 'business' ? 'WhatsApp Business' : 'WhatsApp'}</span>
              </button>
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl border border-[#e2e8f0] py-2.5 text-sm font-semibold text-[#64748b] hover:bg-[#f8fafc]"
              >
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="px-5 py-4 space-y-4">
              {/* Student identity */}
              <div className="flex items-center gap-3 rounded-2xl bg-[#f8fafc] px-4 py-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#dcfce7] text-sm font-bold text-[#15803d]">
                  {initials(student.user.fullName)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[#111827]">{student.user.fullName}</p>
                  <p className="font-mono text-[11px] text-[#9ca3af]">{student.admissionNo}</p>
                </div>
              </div>

              {/* WhatsApp destination */}
              <div className={`flex items-center gap-3 rounded-xl px-4 py-3 ${shareTarget ? 'bg-[#f0fdf4]' : 'bg-[#fef2f2]'}`}>
                <MessageSquare className={`h-4 w-4 shrink-0 ${shareTarget ? 'text-[#16a34a]' : 'text-[#ef4444]'}`} />
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[#9ca3af]">WhatsApp Number</p>
                  {shareTarget ? (
                    <p className="font-semibold text-sm text-[#15803d]">{shareTarget}</p>
                  ) : (
                    <p className="text-sm font-semibold text-[#ef4444]">No WhatsApp number</p>
                  )}
                </div>
              </div>

              {/* WhatsApp App Type Selection (Simple WhatsApp vs WhatsApp Business) */}
              <div className="space-y-1.5">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                  Select WhatsApp Version
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleSelectAppType('regular')}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
                      appType === 'regular'
                        ? 'border-[#16a34a] bg-[#f0fdf4] text-[#15803d] ring-2 ring-[#16a34a]/30 shadow-xs'
                        : 'border-[#e2e8f0] bg-white text-[#64748b] hover:bg-[#f8fafc]'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#16a34a] text-white text-xs font-black shadow-xs">
                      WA
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight text-[#0f172a]">WhatsApp</p>
                      <p className="text-[10px] text-[#16a34a] font-medium">Standard</p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectAppType('business')}
                    className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all active:scale-[0.98] ${
                      appType === 'business'
                        ? 'border-[#1F5A5C] bg-[#e0eff0] text-[#1F5A5C] ring-2 ring-[#1F5A5C]/30 shadow-xs'
                        : 'border-[#e2e8f0] bg-white text-[#64748b] hover:bg-[#f8fafc]'
                    }`}
                  >
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#1F5A5C] text-white text-xs font-black shadow-xs">
                      WB
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold leading-tight text-[#0f172a]">WA Business</p>
                      <p className="text-[10px] text-[#1F5A5C] font-medium">Business</p>
                    </div>
                  </button>
                </div>
              </div>

              {/* Fields */}
              <div className="space-y-3">
                {/* Email — read-only */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                    Email
                  </label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                    <input
                      value={student.user.email}
                      readOnly
                      className="h-12 w-full rounded-xl border-none bg-[#f1f5f9] pl-9 pr-4 text-sm text-[#0f172a] outline-none cursor-default"
                    />
                  </div>
                </div>

                {/* Password */}
                <div>
                  <label className="mb-1.5 block text-[11px] font-semibold uppercase tracking-wider text-[#475569]">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                    <input
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      type={showPwd ? 'text' : 'password'}
                      placeholder="Min. 6 characters"
                      autoComplete="new-password"
                      className="h-12 w-full rounded-xl border-none bg-[#f1f5f9] pl-9 pr-16 text-sm text-[#0f172a] outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#16a34a]/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPwd((p) => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-xs font-semibold text-[#94a3b8] transition hover:bg-[#e2e8f0] hover:text-[#475569]"
                    >
                      {showPwd ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[#94a3b8]">Student&apos;s password will be updated to this value.</p>
                </div>
              </div>

              {/* Message preview */}
              <div className="rounded-xl bg-[#f8fafc] px-4 py-3">
                <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-[#9ca3af]">Message Preview</p>
                <pre className="whitespace-pre-wrap text-xs leading-relaxed text-[#374151]">
{`Your online profile successfully generated on
Manarah Institute

Here is your app link

ANDROID:
${getAppLoginUrl()}

Here is your Institute gmail

${student.user.email}

Here is your password

${showPwd ? password : '********'}`}
                </pre>
              </div>

              {error ? (
                <div className="flex items-start gap-2 rounded-xl bg-[#fef2f2] px-4 py-3 text-sm font-medium text-[#ef4444]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {error}
                </div>
              ) : null}
            </div>

            {/* Footer buttons */}
            <div className="flex gap-2 border-t border-[#f1f5f9] px-5 py-4">
              <button
                type="button"
                onClick={onCancel}
                disabled={loading || password.length < 6}
                className="flex-1 rounded-xl border border-[#e5e7eb] py-3 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb] active:scale-[0.98] disabled:opacity-60"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleShare()}
                disabled={loading}
                className={`flex flex-[2] items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(22,163,74,0.25)] transition active:scale-[0.98] disabled:opacity-60 ${
                  appType === 'business'
                    ? 'bg-[#1F5A5C] hover:bg-[#2D7578]'
                    : 'bg-[#16a34a] hover:bg-[#15803d]'
                }`}
              >
                {loading ? (
                  <>
                    <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                    Sending…
                  </>
                ) : (
                  <>
                    <MessageSquare className="h-4 w-4" />
                    {appType === 'business' ? 'Send on WA Business' : 'Send on WhatsApp'}
                  </>
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────────────────
   Main page client component
───────────────────────────────────────────────────────────────────────── */
export default function AdminStudentsPageClient({
  initialStudents, initialClasses, totalStudents, stats, currentPage, pageSize, viewMode, searchQ, classIdQ, statusQ,
}: {
  initialStudents: StudentItem[]; initialClasses: ClassItem[]; totalStudents: number;
  stats: { total: number; active: number; pendingFees: number; newThisMonth: number };
  currentPage: number; pageSize: number; viewMode: 'grid' | 'list'; searchQ: string; classIdQ: string; statusQ: StatusFilter;
}) {
  const router = useRouter();
  const [students, setStudents] = useState<StudentItem[]>(normalizeStudentsData(initialStudents));
  const [classes, setClasses] = useState<ClassItem[]>(initialClasses);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');

  const [search, setSearch] = useState(searchQ);
  const [classFilter, setClassFilter] = useState(classIdQ);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(statusQ);
  const [view, setView] = useState<'grid' | 'list'>(viewMode);
  const [page, setPage] = useState(currentPage);

  useEffect(() => {
    setStudents(normalizeStudentsData(initialStudents));
    setSearch(searchQ);
    setClassFilter(classIdQ);
    setStatusFilter(statusQ);
    setView(viewMode);
    setPage(currentPage);
  }, [initialStudents, searchQ, classIdQ, statusQ, viewMode, currentPage]);

  const updateFilters = (newParams: Record<string, string>) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, val] of Object.entries(newParams)) {
      if (val) params.set(key, val);
      else params.delete(key);
    }
    router.push(`?${params.toString()}`);
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      if (search !== searchQ) updateFilters({ search, page: '1' });
    }, 500);
    return () => clearTimeout(timer);
  }, [search, searchQ]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [showPromoteModal, setShowPromoteModal] = useState(false);
  const [promoteClassId, setPromoteClassId] = useState('');
  const [bulkLoading, setBulkLoading] = useState(false);

  const [removeConfirmStudent, setRemoveConfirmStudent] = useState<StudentItem | null>(null);
  const [shareConfirmStudent, setShareConfirmStudent] = useState<StudentItem | null>(null);
  const [mobileActionStudent, setMobileActionStudent] = useState<StudentItem | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [form, setForm] = useState<EditFormState>(emptyEditForm);
  const [extraClassFees, setExtraClassFees] = useState<Record<string, { title: string; amount: string }>>({});
  // Mobile collapse states
  const [isDesktop, setIsDesktop] = useState(false);
  const [statsSectionOpen, setStatsSectionOpen] = useState(false);

  useEffect(() => {
    const media = window.matchMedia('(min-width: 640px)');
    const sync = () => setIsDesktop(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const filteredStudents = useMemo(() => {
    return [...students].sort((a, b) =>
      (a.user?.fullName || '').localeCompare(b.user?.fullName || '', undefined, { sensitivity: 'base' })
    );
  }, [students]);
  const PAGE_SIZE = pageSize;
  const totalPages  = Math.max(1, Math.ceil(filteredStudents.length / PAGE_SIZE));
  const pagedStudents = filteredStudents.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const allPageSelected = pagedStudents.length > 0 && pagedStudents.every((s) => selected.has(s.id));


  /* ── Selection ── */
  const toggleSelect = (id: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) {
        n.delete(id);
      } else {
        n.add(id);
      }
      return n;
    });

  const toggleAll = () =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (allPageSelected) {
        pagedStudents.forEach((s) => n.delete(s.id));
      } else {
        pagedStudents.forEach((s) => n.add(s.id));
      }
      return n;
    });

  const clearSelection = () => setSelected(new Set());

  /* ── Data loaders ── */
  const load = async () => {
    setLoading(true);
    try {
      const [sr, cr] = await Promise.all([
        fetch('/api/students', { credentials: 'same-origin' }),
        fetch('/api/classes', { credentials: 'same-origin' })
      ]);
      if (isUnauthorizedResponse(sr) || isUnauthorizedResponse(cr)) {
        setMessage(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      const sd = sr.ok ? await sr.json() : [];
      const cd = cr.ok ? await cr.json() : [];
      setStudents(normalizeStudentsData(sd));
      setClasses(
        Array.isArray(cd)
          ? [...cd].sort((a, b) =>
              `${a.name || ''} ${a.section || ''}`.localeCompare(`${b.name || ''} ${b.section || ''}`)
            )
          : []
      );
    } finally { setLoading(false); }
  };

  const clearFilters = () => { setClassFilter(''); setSearch(''); setStatusFilter('all'); };
  const hasActiveFilters = Boolean(search.trim() || classFilter || statusFilter !== 'all');

  /* ── Edit ── */
  const openEdit = async (student: StudentItem) => {
    setMessage('');
    try {
      const res = await fetch(`/api/students?id=${encodeURIComponent(student.id)}`, {
        credentials: 'same-origin'
      });
      if (isUnauthorizedResponse(res)) {
        setMessage(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      const freshStudent = (res.ok ? await res.json().catch(() => null) : null) as StudentItem | null;
      const source = freshStudent ?? student;
      const wa = parseWhatsApp(source.whatsApp);
      const latestFee = source.fees?.[0];
      const grossFeeAmount = latestFee ? Math.max(Number(latestFee.amount), 0) : '';
      setForm({
        id: source.id,
        fullName: source.user.fullName,
        fatherName: source.fatherName ?? '',
        dateOfBirth: source.dateOfBirth ? String(source.dateOfBirth).slice(0, 10) : '',
        aadharNo: source.aadharNo ?? '',
        gender: (source.gender as 'MALE' | 'FEMALE' | '') || '',
        whatsappCode: wa.code,
        whatsappNumber: wa.number,
        phone: source.user.phone ?? '',
        email: source.user.email,
        currentAddress: source.currentAddress ?? '',
        schoolName: source.schoolName ?? '',
        rollNumber: source.rollNumber ?? '',
        classId: source.classId ?? '',
        extraClassIds: Array.isArray(source.extraClassIds) ? source.extraClassIds.filter((id) => id !== source.classId) : [],
        joinDate: source.joinDate ? String(source.joinDate).slice(0, 10) : '',
        password: '',
        feeCategory: latestFee?.feeCategory ?? '',
        feeType: latestFee?.feeType ?? '',
        feeTitle: latestFee?.title ?? 'Monthly Tuition Fee',
        fromDate: latestFee?.fromDate ? String(latestFee.fromDate).slice(0, 10) : '',
        toDate: latestFee?.toDate ? String(latestFee.toDate).slice(0, 10) : '',
        feeAmount: latestFee ? String(grossFeeAmount) : '',
        feeDiscount: latestFee?.discount ?? '0',
        feeDueDate: latestFee?.dueDate ? String(latestFee.dueDate).slice(0, 10) : new Date().toISOString().slice(0, 10),
        partialFeeSupported: Boolean(latestFee?.partialFeeSupported),
        collectOnMonthStart: Boolean(latestFee?.collectOnMonthStart),
      });
      setExtraClassFees({});
      setEditOpen(true);
    } catch {
      setMessage('Network error while loading student data.');
    }
  };

  const saveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const original = students.find((s) => s.id === form.id) ?? null;
      const latestFee = original?.fees?.[0] ?? null;
      const { whatsappCode, whatsappNumber, ...rest } = form;
      const payload: Record<string, string | number | boolean | string[] | null> = { id: form.id };
      for (const [key, value] of Object.entries(rest)) {
        if (typeof value === 'string') {
          if (value.trim() !== '') payload[key] = key === 'email' ? value.trim().toLowerCase() : value;
        } else if (typeof value === "boolean") {
          payload[key] = value;
        }
      }

      const whatsappRaw = (whatsappCode + whatsappNumber).trim();
      if (whatsappNumber.trim()) {
        const normalizedWhatsApp = normalizeWhatsAppNumber(whatsappRaw);
        if (!normalizedWhatsApp) {
          setMessage('WhatsApp number must include a valid country code, or use local Pakistan format like 03xxxxxxxxx.');
          return;
        }
        const originalWhatsApp = normalizeWhatsAppNumber(original?.whatsApp ?? original?.guardianPhone ?? null);
        if (normalizedWhatsApp !== originalWhatsApp) {
          payload.whatsApp = normalizedWhatsApp;
        }
      }

      payload.extraClassIds = Array.from(new Set(form.extraClassIds.filter(Boolean))).filter((classId) => classId !== form.classId);

      const feeChanged = Boolean(latestFee) && (
        form.feeCategory !== (latestFee?.feeCategory ?? '') ||
        form.feeType !== (latestFee?.feeType ?? '') ||
        form.feeTitle !== (latestFee?.title ?? 'Monthly Tuition Fee') ||
        form.fromDate !== (latestFee?.fromDate ? String(latestFee.fromDate).slice(0, 10) : '') ||
        form.toDate !== (latestFee?.toDate ? String(latestFee.toDate).slice(0, 10) : '') ||
        form.feeAmount !== String(Math.max(Number(latestFee?.amount ?? 0), 0)) ||
        form.feeDiscount !== String(latestFee?.discount ?? '0') ||
        form.feeDueDate !== (latestFee?.dueDate ? String(latestFee.dueDate).slice(0, 10) : '') ||
        form.partialFeeSupported !== Boolean(latestFee?.partialFeeSupported) ||
        form.collectOnMonthStart !== Boolean(latestFee?.collectOnMonthStart)
      );

      if (feeChanged) {
        payload.feeCategory = form.feeCategory || null;
        payload.feeType = form.feeType || null;
        payload.feeTitle = form.feeTitle;
        payload.fromDate = form.fromDate || null;
        payload.toDate = form.toDate || null;
        payload.feeAmount = form.feeAmount;
        payload.feeDiscount = form.feeDiscount;
        payload.feeDueDate = form.feeDueDate;
        payload.partialFeeSupported = form.partialFeeSupported;
        payload.collectOnMonthStart = form.collectOnMonthStart;
      }

      const extraFeesPayload = form.extraClassIds
        .filter(Boolean)
        .map((cId) => {
          const cls = classes.find((c) => c.id === cId);
          const entry = extraClassFees[cId];
          const amt = Number(entry?.amount || 0);
          const title = entry?.title?.trim() || (cls ? `Monthly Tuition Fee - ${cls.name} ${cls.section}`.trim() : 'Additional Program Fee');
          return { classId: cId, title, amount: amt };
        })
        .filter((item) => Number.isFinite(item.amount) && item.amount > 0);

      const res = await fetch('/api/students', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          ...(extraFeesPayload.length > 0 ? { extraClassFees: extraFeesPayload } : {})
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (isUnauthorizedResponse(res)) {
        setMessage(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      if (!res.ok) { setMessage(data?.error ?? 'Unable to update student'); return; }
      setMessage('Student updated.');
      setEditOpen(false);
      setForm(emptyEditForm);
      await load();
    } catch { setMessage('Network error.'); }
    finally { setSaving(false); }
  };
  /* ── Remove ── */
  const removeStudent = async (student: StudentItem) => {
    setMessage('');
    const res = await fetch(`/api/students?id=${student.id}`, { method: 'DELETE', credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (isUnauthorizedResponse(res)) {
      setMessage(SESSION_EXPIRED_MESSAGE);
      redirectToAdminLogin();
      return;
    }
    if (!res.ok) { setMessage(data?.error ?? 'Unable to delete'); return; }
    setMessage('Student removed.');
    clearSelection();
    await load();
  };

  /* ── Bulk delete ── */
  const bulkDelete = async () => {
    if (!window.confirm(`Delete ${selected.size} student(s)? This cannot be undone.`)) return;
    setBulkLoading(true);
    try {
      const responses = await Promise.all(
        Array.from(selected).map((id) => fetch(`/api/students?id=${id}`, { method: 'DELETE', credentials: 'same-origin' }))
      );
      if (responses.some(isUnauthorizedResponse)) {
        setMessage(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      clearSelection();
      await load();
      setMessage(`${selected.size} student(s) deleted.`);
    } finally { setBulkLoading(false); }
  };

  /* ── Bulk promote ── */
  const bulkPromote = async () => {
    if (!promoteClassId) return;
    setBulkLoading(true);
    try {
      const responses = await Promise.all(
        Array.from(selected).map((id) =>
          fetch('/api/students', {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id, classId: promoteClassId }),
          })
        )
      );
      if (responses.some(isUnauthorizedResponse)) {
        setMessage(SESSION_EXPIRED_MESSAGE);
        redirectToAdminLogin();
        return;
      }
      setShowPromoteModal(false);
      setPromoteClassId('');
      clearSelection();
      await load();
      setMessage(`${selected.size} student(s) promoted.`);
    } finally { setBulkLoading(false); }
  };

  /* ── Share credentials ── */
  const shareCredentials = (student: StudentItem) => {
    setShareConfirmStudent(student);
  };

  /* ── Stats cards config ── */
  /* ════════════════════════════════════════════════════════════════════ */
  return (
    <div className="w-full min-w-0 space-y-5 overflow-x-hidden pb-20 sm:pb-5">

      {/* ── UNIFIED HERO & STATS HEADER ── */}
      <section className="rounded-2xl bg-white border border-[#e2e8f0] p-4 sm:p-6 shadow-[0_2px_8px_rgba(0,0,0,0.04)] space-y-4 sm:space-y-5">
        
        {/* Top Title & Enroll Action */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
          <div>
            <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#64748b]">Student Management</span>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0f172a] mt-0.5">Students Dashboard</h1>
            <p className="text-xs sm:text-sm text-[#64748b] mt-0.5">
              Manage enrollments, track attendance & fees, and monitor student records.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/admin/students/enroll"
              className="h-10 sm:h-11 px-4 sm:px-5 text-xs sm:text-sm font-bold bg-gradient-to-r from-[#1F5A5C] to-[#2D7578] text-white hover:brightness-105 active:scale-[0.98] rounded-xl shadow-2xs transition-all inline-flex items-center justify-center gap-2 w-full sm:w-auto"
            >
              <UserPlus size={16} />
              <span>+ Enroll Student</span>
            </Link>
          </div>
        </div>

        {/* 4 Stats KPI Cards (Always crisp and visible in 2x2 grid on mobile) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 pt-1">
          <div className="rounded-xl bg-[#f8fafc] border border-[#e2e8f0] p-3 sm:p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#e0eff0] text-[#1F5A5C]">
              <Users size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#64748b] truncate">Total Students</p>
              <p className="text-base sm:text-xl font-extrabold text-[#0f172a]">{stats.total}</p>
            </div>
          </div>

          <div className="rounded-xl bg-[#f0fdf4] border border-[#bbf7d0] p-3 sm:p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#dcfce7] text-[#15803d]">
              <UserCheck size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#15803d] truncate">Active</p>
              <p className="text-base sm:text-xl font-extrabold text-[#15803d]">{stats.active}</p>
            </div>
          </div>

          <div className="rounded-xl bg-[#fffbeb] border border-[#fde68a] p-3 sm:p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fef3c7] text-[#b45309]">
              <AlertCircle size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#b45309] truncate">Fees Pending</p>
              <p className="text-base sm:text-xl font-extrabold text-[#b45309]">{stats.pendingFees}</p>
            </div>
          </div>

          <div className="rounded-xl bg-[#fef2f2] border border-[#fecaca] p-3 sm:p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#fee2e2] text-[#b91c1c]">
              <TrendingUp size={20} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#b91c1c] truncate">New (Month)</p>
              <p className="text-base sm:text-xl font-extrabold text-[#b91c1c]">{stats.newThisMonth}</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── FILTER & SEARCH BAR ── */}
      <section className="rounded-2xl bg-white border border-[#e2e8f0] p-4 sm:p-5 shadow-[0_2px_8px_rgba(0,0,0,0.04)] space-y-3.5">
        
        {/* Search Input */}
        <div className="relative">
          <label className="flex h-11 items-center gap-2.5 rounded-xl bg-[#f8fafc] border border-[#e2e8f0] px-3.5 transition focus-within:bg-white focus-within:ring-2 focus-within:ring-[#1F5A5C]/20 focus-within:border-[#1F5A5C]">
            <Search className="h-4 w-4 shrink-0 text-[#94a3b8]" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by student name, admission no, or phone…"
              className="w-full bg-transparent text-xs sm:text-sm text-[#0f172a] outline-none placeholder:text-[#94a3b8]"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#94a3b8] hover:bg-[#e2e8f0] hover:text-[#0f172a] transition"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </label>
        </div>

        {/* Filters Controls Row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Class Dropdown */}
            <select
              value={classFilter}
              onChange={(e) => updateFilters({ classId: e.target.value, page: '1' })}
              className="h-10 rounded-xl bg-[#f8fafc] border border-[#cbd5e1] px-3 text-xs sm:text-sm font-semibold text-[#0f172a] outline-none focus:ring-2 focus:ring-[#1F5A5C]/20 focus:border-[#1F5A5C] transition cursor-pointer"
              aria-label="Filter by class"
            >
              <option value="">All Classes & Sections</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} – {c.section}
                </option>
              ))}
            </select>

            {/* Status Filter Chips */}
            <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
              {STATUS_FILTERS.map((filter) => (
                <button
                  key={filter.value}
                  type="button"
                  onClick={() => updateFilters({ status: filter.value, page: '1' })}
                  className={`shrink-0 inline-flex h-9 items-center justify-center rounded-xl px-3 text-xs font-bold transition-all active:scale-95 ${
                    statusFilter === filter.value
                      ? 'bg-gradient-to-r from-[#1F5A5C] to-[#2D7578] text-white shadow-2xs'
                      : 'bg-[#f8fafc] border border-[#e2e8f0] text-[#64748b] hover:bg-[#f1f5f9] hover:text-[#0f172a]'
                  }`}
                >
                  {filter.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Tools (Reset & View Toggle) */}
          <div className="flex items-center gap-2 ml-auto sm:ml-0">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="h-9 inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] px-3 text-xs font-bold text-[#64748b] hover:text-[#0f172a] hover:bg-[#f1f5f9] transition active:scale-95"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>Reset</span>
              </button>
            )}

            <div className="flex items-center gap-1 rounded-xl bg-[#f1f5f9] p-1 border border-[#e2e8f0]">
              <button
                type="button"
                onClick={() => updateFilters({ view: 'grid', page: '1' })}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${
                  view === 'grid'
                    ? 'bg-white text-[#1F5A5C] shadow-xs'
                    : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
                title="Grid View"
              >
                <Grid3X3 size={15} />
              </button>
              <button
                type="button"
                onClick={() => updateFilters({ view: 'list', page: '1' })}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-all ${
                  view === 'list'
                    ? 'bg-white text-[#1F5A5C] shadow-xs'
                    : 'text-[#64748b] hover:text-[#0f172a]'
                }`}
                title="List View"
              >
                <List size={15} />
              </button>
            </div>
          </div>
        </div>

        {message ? <p className="text-xs sm:text-sm font-semibold text-[#16a34a]">{message}</p> : null}
      </section>


      {/* ── STUDENT LIST ── */}
      <section className="rounded-2xl bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06),0_8px_32px_rgba(0,0,0,0.04)]">

        {/* List header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#f1f5f9] px-5 py-4">
          <div className="flex items-center gap-3">
            <input type="checkbox" checked={allPageSelected} onChange={toggleAll}
              className="h-4 w-4 rounded accent-[#16a34a]" title="Select all on page" />
            <h2 className="text-base font-bold text-[#111827]">Student Directory</h2>
          </div>
          <div className="flex items-center gap-2">
            {selected.size > 0 ? (
              <span className="rounded-full bg-[#dcfce7] px-3 py-1 text-xs font-semibold text-[#15803d]">
                {selected.size} selected
              </span>
            ) : null}
            <span className="rounded-full bg-[#f3f4f5] px-3 py-1 text-xs font-semibold text-[#374151]">
              {filteredStudents.length} {filteredStudents.length === 1 ? 'student' : 'students'}
            </span>
          </div>
        </div>

        {/* Bulk action bar */}
        {selected.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-b border-[#f1f5f9] bg-[#f0fdf4] px-5 py-3">
            <span className="text-sm font-semibold text-[#15803d]">{selected.size} selected</span>
            <div className="ml-auto flex flex-wrap gap-2">
              <button
                onClick={() => router.push('/admin/messages')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#374151] shadow-sm ring-1 ring-[#e5e7eb] transition hover:bg-[#f9fafb]"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                Message
              </button>
              <button
                onClick={() => { setPromoteClassId(''); setShowPromoteModal(true); }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-[#374151] shadow-sm ring-1 ring-[#e5e7eb] transition hover:bg-[#f9fafb]"
              >
                <TrendingUp className="h-3.5 w-3.5" />
                Promote Class
              </button>
              <button
                onClick={() => void bulkDelete()}
                disabled={bulkLoading}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#fee2e2] px-3 py-2 text-xs font-semibold text-[#b91c1c] transition hover:bg-[#fecaca] disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
              <button onClick={clearSelection} className="rounded-xl p-2 text-[#9ca3af] transition hover:text-[#374151]">
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {view === 'grid' ? (
          // Grid view
          <div className="p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {pagedStudents.map((student) => {
                const bg = ['#7c3aed', '#0891b2', '#059669', '#d97706', '#dc2626', '#2563eb'][student.user.fullName.charCodeAt(0) % 6];
                return (
                  <div
                    key={student.id}
                    className={`rounded-xl border border-[#e5e7eb] bg-white p-4 shadow-sm hover:shadow-md transition-shadow cursor-pointer ${
                      selected.has(student.id) ? 'ring-2 ring-[#16a34a]' : ''
                    }`}
                    onClick={() => router.push(`/admin/students/${student.id}`)}
                  >
                    <div className="flex items-start gap-3 mb-3">
                      <input
                        type="checkbox"
                        checked={selected.has(student.id)}
                        onChange={() => toggleSelect(student.id)}
                        onClick={(e) => e.stopPropagation()}
                        className="h-4 w-4 rounded accent-[#16a34a] mt-1 cursor-pointer"
                      />
                      <div
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-sm font-bold text-white shrink-0"
                        style={{ backgroundColor: bg }}
                      >
                        {initials(student.user.fullName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-[#0f172a] truncate">{student.user.fullName}</p>
                        <p className="text-xs text-[#6b7280] truncate">
                          {student.class?.name || 'No class'}
                          {student.extraClassIds && student.extraClassIds.length > 0
                            ? ` +${student.extraClassIds.length} more`
                            : ''}
                        </p>
                      </div>
                      <div className="hidden md:block" onClick={(e) => e.stopPropagation()}>
                        <StudentActionMenu
                          student={student}
                          onEdit={() => openEdit(student)}
                          onShare={() => shareCredentials(student)}
                          canShare={Boolean(student.whatsApp?.trim() || student.guardianPhone?.trim())}
                          onRemoveClick={() => setRemoveConfirmStudent(student)}
                          onMessage={() => router.push('/admin/messages')}
                          onViewAttendance={() => router.push(`/admin/students/${student.id}/attendance`)}
                          onViewFees={() => router.push(`/admin/students/${student.id}/fees`)}
                          onViewProgress={() => router.push(`/admin/reports/individual-complete?studentId=${student.id}`)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setMobileActionStudent(student); }}
                        className="flex h-11 w-11 shrink-0 self-start items-center justify-center rounded-xl text-[#9ca3af] hover:bg-[#f3f4f6] md:hidden"
                        aria-label="Open student actions"
                      >
                        <MoreVertical className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="flex justify-between items-center">
                        <span className="text-[#6b7280]">Status</span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          student.user.isActive ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                        }`}>
                          {student.user.isActive ? '● Active' : '● Closed'}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#6b7280]">Attendance</span>
                        <span className="font-semibold text-[#0f172a]">{student.attendancePercentage ?? 0}%</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#6b7280]">Fee Status</span>
                        <span className={`font-semibold ${
                          student.feeStatus === 'PAID' ? 'text-[#16a34a]' :
                          student.feeStatus === 'UNPAID' || student.feeStatus === 'PARTIAL' ? 'text-[#d97706]' :
                          'text-[#dc2626]'
                        }`}>
                          {student.feeStatus || 'UNPAID'}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          // List view
          <>
            {/* Column headers */}
            <div className="hidden border-b border-[#f1f5f9] bg-[#fafafa] px-5 py-2.5 md:grid md:grid-cols-[auto_1fr_220px_160px_44px] md:gap-4 lg:grid-cols-[auto_1fr_240px_180px_44px]">
              <div className="w-10" />
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9ca3af]">Student</p>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9ca3af]">Class / Attendance</p>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9ca3af]">Fee / Activity</p>
              <div />
            </div>

            {/* Desktop rows */}
            <div className="hidden divide-y divide-[#f8fafc] md:block">
          {pagedStudents.map((student) => {
            const att = Math.max(0, Math.min(100, student.attendancePercentage ?? 0));
            const feeStatus = student.feeStatus ?? 'UNPAID';
            const isSelected = selected.has(student.id);

            return (
              <div
                key={student.id}
                className={`grid grid-cols-[auto_1fr_220px_160px_44px] items-start gap-4 px-5 py-4 transition-colors lg:grid-cols-[auto_1fr_240px_180px_44px] ${
                  isSelected ? 'bg-[#f0fdf4]' : 'hover:bg-[#fafafa]'
                }`}
              >
                {/* Checkbox + Avatar */}
                <div className="flex w-10 flex-col items-center gap-2 pt-0.5">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(student.id)}
                    onClick={(e) => e.stopPropagation()}
                    className="h-4 w-4 rounded accent-[#16a34a]"
                  />
                  <div className={`flex h-9 w-9 items-center justify-center rounded-full text-xs font-bold ${
                    isSelected ? 'bg-[#bbf7d0] text-[#15803d]' : 'bg-[#f0fdf4] text-[#16a34a]'
                  }`}>
                    {initials(student.user.fullName)}
                  </div>
                </div>

                {/* Identity */}
                <div className="min-w-0">
                  <Link
                    href={`/admin/students/${student.id}`}
                    className="block truncate font-semibold text-[#111827] transition hover:text-[#16a34a]"
                  >
                    {student.user.fullName}
                  </Link>
                  <p className="mt-0.5 min-w-0 truncate text-xs text-[#9ca3af]" title={student.user.email}>{student.user.email}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      student.user.isActive ? 'bg-[#dcfce7] text-[#15803d]' : 'bg-[#fee2e2] text-[#b91c1c]'
                    }`}>
                      {student.user.isActive ? (
                        student.rejoinDate ? (
                          <>● Active <span className="font-normal opacity-75">(Rejoined {new Date(student.rejoinDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})</span></>
                        ) : '● Active'
                      ) : (
                        student.leaveDate ? (
                          <>● Closed <span className="font-normal opacity-75">({new Date(student.leaveDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })})</span></>
                        ) : '● Closed'
                      )}
                    </span>
                    {student.guardianPhone ? (
                      <span className="text-[11px] text-[#9ca3af]">{student.guardianPhone}</span>
                    ) : null}
                  </div>
                </div>

                {/* Class + Attendance */}
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-[#9ca3af]">{student.admissionNo}</p>
                  <p className="mt-0.5 truncate text-sm font-medium text-[#374151]">
                    {student.class ? `${student.class.name} – ${student.class.section}` : 'Not assigned'}
                    {student.extraClassIds && student.extraClassIds.length > 0
                      ? ` (+${student.extraClassIds.length} program${student.extraClassIds.length > 1 ? 's' : ''})`
                      : ''}
                  </p>
                  <div className="mt-2">
                    <div className="mb-1 flex items-center justify-between">
                      <span className="text-[10px] text-[#9ca3af]">Attendance</span>
                      <span className="text-[10px] font-semibold text-[#374151]">{att}%</span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#f1f5f9]">
                      <div
                        className="h-1.5 rounded-full transition-all"
                        style={{ width: `${att}%`, backgroundColor: attendanceBarColor(att) }}
                      />
                    </div>
                  </div>
                </div>

                {/* Fee + Activity */}
                <div className="flex flex-col items-start gap-1">
                  <span className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${feeBadgeClass(feeStatus)}`}>
                    {feeStatus}
                  </span>
                  <p className="text-[11px] text-[#9ca3af]">{formatLastActivity(student.lastActivityAt)}</p>
                </div>

                {/* Action menu */}
                <div className="flex justify-end">
                  <StudentActionMenu
                    student={student}
                    onEdit={() => openEdit(student)}
                    onShare={() => shareCredentials(student)}
                    canShare={Boolean(student.whatsApp?.trim() || student.guardianPhone?.trim())}
                    onRemoveClick={() => setRemoveConfirmStudent(student)}
                    onMessage={() => router.push('/admin/messages')}
                    onViewAttendance={() => router.push(`/admin/students/${student.id}/attendance`)}
                    onViewFees={() => router.push(`/admin/students/${student.id}/fees`)}
                    onViewProgress={() => router.push(`/admin/reports/individual-complete?studentId=${student.id}`)}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Mobile cards — compact 2-line layout */}
        <div className="divide-y divide-[#f8fafc] md:hidden">
          {pagedStudents.map((student) => {
            const att = Math.max(0, Math.min(100, student.attendancePercentage ?? 0));
            const feeStatus = student.feeStatus ?? 'UNPAID';
            const isSelected = selected.has(student.id);
            const latestFee = student.fees?.[0];
            const totalRemainingAll = (student.fees ?? []).reduce((sum, f) => sum + Number(f.remaining ?? 0), 0);
            const feeAmount = totalRemainingAll > 0
              ? totalRemainingAll
              : (latestFee ? Math.max(Number(latestFee.amount) - Number(latestFee.discount), 0) : 0);
            const dueDateStr = latestFee && latestFee.dueDate
              ? new Date(latestFee.dueDate).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              : '—';

            return (
              <div key={student.id} className={`p-3 transition-colors ${isSelected ? 'bg-[#f0fdf4]' : ''}`}>
                {/* Checkbox + Avatar + Name + Status — line 1 */}
                <div className="flex items-center gap-2 mb-2">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(student.id)}
                    className="h-5 w-5 rounded accent-[#16a34a] shrink-0"
                  />
                  <Link
                    href={`/admin/students/${student.id}`}
                    className="flex-1 min-w-0 flex items-baseline gap-2 flex-wrap"
                  >
                    <span className="truncate text-sm font-semibold text-[#111827]">
                      {student.user.fullName}
                    </span>
                    {!student.user.isActive && (
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold bg-[#fee2e2] text-[#b91c1c]">
                        Closed
                      </span>
                    )}
                    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${feeBadgeClass(feeStatus)}`}>
                      {feeStatus}
                    </span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setMobileActionStudent(student)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[#9ca3af] hover:bg-[#f3f4f6] active:bg-[#e5e7eb]"
                    aria-label="Open student actions"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>

                {/* Attendance • Amount • Due — line 2 */}
                <div className="flex items-center gap-2 text-xs text-[#6b7280] pl-7 ml-0">
                  <span style={{ color: attendanceBarColor(att) }} className="font-semibold shrink-0">
                    {att}%
                  </span>
                  <span className="text-[#d1d5db]">•</span>
                  <span className="shrink-0">{formatPkr(feeAmount)}</span>
                  <span className="text-[#d1d5db]">•</span>
                  <span className="shrink-0">{dueDateStr}</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* Loading */}
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#16a34a] border-t-transparent" />
            <span className="ml-2 text-sm text-[#9ca3af]">Loading…</span>
          </div>
        ) : null}
          </>
        )}

        {/* Empty */}
        {!loading && filteredStudents.length === 0 ? <EmptyState /> : null}

        {/* Pagination */}
        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-[#f1f5f9] px-5 py-4">
            <p className="text-xs text-[#9ca3af]">
              Showing <span className="font-semibold text-[#374151]">{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filteredStudents.length)}</span> of <span className="font-semibold text-[#374151]">{filteredStudents.length}</span>
            </p>
            <div className="flex items-center gap-1">
              <button
                onClick={() => updateFilters({ page: String(Math.max(1, page - 1)) })}
                disabled={page === 1}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f3f4f5] text-[#6b7280] transition hover:bg-[#e9eaeb] disabled:opacity-40 sm:h-8 sm:w-8"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                const start = Math.max(1, Math.min(page - 2, totalPages - 4));
                const p = start + i;
                return (
                  <button
                    key={p}
                    onClick={() => updateFilters({ page: String(p) })}
                    className={`flex h-11 w-11 items-center justify-center rounded-xl text-xs font-semibold transition sm:h-8 sm:w-8 ${
                      p === page
                        ? 'bg-[#16a34a] text-white shadow-[0_4px_12px_rgba(22,163,74,0.3)]'
                        : 'bg-[#f3f4f5] text-[#6b7280] hover:bg-[#e9eaeb]'
                    }`}
                  >
                    {p}
                  </button>
                );
              })}
              <button
                onClick={() => updateFilters({ page: String(Math.min(totalPages, page + 1)) })}
                disabled={page === totalPages}
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#f3f4f5] text-[#6b7280] transition hover:bg-[#e9eaeb] disabled:opacity-40 sm:h-8 sm:w-8"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}
      </section>

      {/* ── SHARE CREDENTIALS MODAL ── */}
      {shareConfirmStudent ? (
        <ShareCredentialsModal
          student={shareConfirmStudent}
          onCancel={() => setShareConfirmStudent(null)}
        />
      ) : null}

      {/* ── REMOVE CONFIRM MODAL ── */}
      {removeConfirmStudent ? (
        <RemoveConfirmModal
          student={removeConfirmStudent}
          onConfirm={async () => {
            const s = removeConfirmStudent;
            setRemoveConfirmStudent(null);
            await removeStudent(s);
          }}
          onCancel={() => setRemoveConfirmStudent(null)}
        />
      ) : null}

      {/* ── MOBILE ACTION SHEET ── */}
      {mobileActionStudent ? (
        <div className="fixed inset-0 z-50 flex items-end bg-black/40 md:hidden" onClick={() => setMobileActionStudent(null)}>
          <div className="w-full rounded-t-2xl bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="mb-3 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#f0fdf4] text-sm font-bold text-[#16a34a]">
                {initials(mobileActionStudent.user.fullName)}
              </div>
              <div>
                <p className="font-bold text-[#111827]">{mobileActionStudent.user.fullName}</p>
                <p className="text-xs text-[#9ca3af]">{mobileActionStudent.admissionNo}</p>
              </div>
            </div>
            <div className="space-y-0.5">
              <Link
                href={`/admin/students/${mobileActionStudent.id}`}
                className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
                onClick={() => setMobileActionStudent(null)}
              >
                <Eye className="h-4 w-4 text-[#9ca3af]" />
                View Profile
              </Link>
              <button
                onClick={() => { const s = mobileActionStudent; setMobileActionStudent(null); openEdit(s); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
              >
                <Pencil className="h-4 w-4 text-[#9ca3af]" />
                Edit Student
              </button>
              <button
                onClick={() => { setMobileActionStudent(null); router.push('/admin/messages'); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
              >
                <MessageSquare className="h-4 w-4 text-[#9ca3af]" />
                Send Message
              </button>
              <button
                onClick={() => { const s = mobileActionStudent; setMobileActionStudent(null); router.push(`/admin/students/${s.id}/attendance`); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
              >
                <Calendar className="h-4 w-4 text-[#9ca3af]" />
                View Attendance
              </button>
              <button
                onClick={() => { const s = mobileActionStudent; setMobileActionStudent(null); router.push(`/admin/students/${s.id}/fees`); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
              >
                <DollarSign className="h-4 w-4 text-[#9ca3af]" />
                View Fees
              </button>
              <button
                onClick={() => { const s = mobileActionStudent; setMobileActionStudent(null); shareCredentials(s); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#1a1c2e] transition hover:bg-[#f8fafc]"
              >
                <KeyRound className="h-4 w-4 text-[#9ca3af]" />
                Share Credentials
              </button>
              <div className="mx-2 my-1.5 border-t border-[#f1f5f9]" />
              <button
                onClick={() => { const s = mobileActionStudent; setMobileActionStudent(null); setRemoveConfirmStudent(s); }}
                className="flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-[#ef4444] transition hover:bg-[#fef2f2]"
              >
                <Trash2 className="h-4 w-4 text-[#ef4444]" />
                Remove Student
              </button>
            </div>
          </div>
        </div>
      ) : null}


      {/* ── PROMOTE MODAL ── */}
      {showPromoteModal ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-[0_20px_60px_rgba(0,0,0,0.15)]">
            <h3 className="text-lg font-bold text-[#111827]">Promote Students</h3>
            <p className="mt-1 text-sm text-[#6b7280]">
              Move <strong>{selected.size}</strong> student(s) to a new class.
            </p>
            <select
              value={promoteClassId}
              onChange={(e) => setPromoteClassId(e.target.value)}
              className="mt-4 h-11 w-full rounded-xl border-none bg-[#f3f4f5] px-3 text-sm text-[#374151] outline-none focus:ring-2 focus:ring-[#16a34a]/30"
            >
              <option value="">Select target class…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name} – {c.section}</option>)}
            </select>
            <div className="mt-4 flex gap-2">
              <button
                onClick={() => void bulkPromote()}
                disabled={!promoteClassId || bulkLoading}
                className="flex-1 rounded-xl bg-[#16a34a] py-2.5 text-sm font-semibold text-white shadow-[0_4px_12px_rgba(22,163,74,0.3)] transition hover:bg-[#15803d] disabled:opacity-50"
              >
                {bulkLoading ? 'Promoting…' : 'Promote'}
              </button>
              <button
                onClick={() => setShowPromoteModal(false)}
                className="flex-1 rounded-xl border border-[#e5e7eb] py-2.5 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ── EDIT MODAL ── */}
      {editOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4"
          onClick={() => setEditOpen(false)}
        >
          <div
            className="max-h-[96vh] w-full sm:max-w-2xl overflow-y-auto rounded-t-2xl sm:rounded-2xl bg-[#f8fafc] shadow-[0_-4px_40px_rgba(0,0,0,0.18)] sm:shadow-[0_20px_60px_rgba(0,0,0,0.2)]"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky header */}
            <div className="sticky top-0 z-10 flex items-center justify-between rounded-t-2xl bg-white px-5 py-4 shadow-[0_1px_0_#f1f5f9]">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#f0fdf4]">
                  <Pencil className="h-4 w-4 text-[#16a34a]" />
                </div>
                <div>
                  <p className="font-semibold leading-tight text-[#0f172a]">Edit Student</p>
                  <p className="min-w-0 max-w-[200px] truncate text-xs text-[#94a3b8]" title={form.fullName}>{form.fullName || 'Update student details'}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-xl text-[#94a3b8] transition hover:bg-[#f1f5f9] hover:text-[#374151]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={saveStudent} className="space-y-3 p-4 sm:p-5">

              {/* ── Section 1: Student Information ── */}
              <div className="rounded-2xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f0fdf4]">
                    <User className="h-4 w-4 text-[#16a34a]" />
                  </div>
                  <p className="font-semibold text-[#0f172a]">Student Information</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <EField label="Student Name *" icon={User}>
                    <input
                      value={form.fullName}
                      onChange={e => setForm(p => ({ ...p, fullName: e.target.value }))}
                      placeholder="Full name"
                      required
                      className={eInputCls()}
                    />
                  </EField>
                  <EField label="Father Name" icon={Users}>
                    <input
                      value={form.fatherName}
                      onChange={e => setForm(p => ({ ...p, fatherName: e.target.value }))}
                      placeholder="Father's full name"
                      className={eInputCls()}
                    />
                  </EField>
                  <EField label="Date of Birth" icon={Calendar}>
                    <input
                      value={form.dateOfBirth}
                      onChange={e => setForm(p => ({ ...p, dateOfBirth: e.target.value }))}
                      type="date"
                      className={eInputCls()}
                    />
                  </EField>
                  <EField label="Aadhar Number" icon={Hash}>
                    <input
                      value={form.aadharNo}
                      onChange={e => setForm(p => ({ ...p, aadharNo: e.target.value }))}
                      placeholder="XXXX XXXX XXXX"
                      maxLength={14}
                      className={eInputCls()}
                    />
                  </EField>
                </div>
                {/* Gender */}
                <div className="mt-4">
                  <label className={eLabelCls}>Gender</label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['MALE', 'FEMALE'] as const).map(g => (
                      <label
                        key={g}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl border-2 p-3 transition-all ${
                          form.gender === g
                            ? 'border-[#16a34a] bg-[#f0fdf4]'
                            : 'border-[#e2e8f0] bg-white hover:border-[#bbf7d0]'
                        }`}
                      >
                        <input
                          type="radio" name="edit-gender" value={g}
                          checked={form.gender === g}
                          onChange={() => setForm(p => ({ ...p, gender: g }))}
                          className="hidden"
                        />
                        <div className={`flex h-4.5 w-4.5 items-center justify-center rounded-full border-2 transition-all ${
                          form.gender === g ? 'border-[#16a34a] bg-[#16a34a]' : 'border-[#cbd5e1]'
                        }`}>
                          {form.gender === g && <div className="h-1.5 w-1.5 rounded-full bg-white" />}
                        </div>
                        <span className={`text-sm font-semibold ${form.gender === g ? 'text-[#15803d]' : 'text-[#374151]'}`}>
                          {g === 'MALE' ? '♂ Male' : '♀ Female'}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              {/* ── Section 2: Contact Information ── */}
              <div className="rounded-2xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#f0f9ff]">
                    <Phone className="h-4 w-4 text-[#0ea5e9]" />
                  </div>
                  <p className="font-semibold text-[#0f172a]">Contact Information</p>
                </div>
                <div className="space-y-4">
                  {/* WhatsApp */}
                  <div>
                    <label className={eLabelCls}>WhatsApp Number</label>
                    <div className="flex gap-2">
                      <select
                        value={form.whatsappCode}
                        onChange={e => setForm(p => ({ ...p, whatsappCode: e.target.value }))}
                        className="h-11 rounded-xl border-none bg-[#f1f5f9] px-2 text-sm text-[#0f172a] outline-none focus:ring-2 focus:ring-[#16a34a]/25 focus:bg-white"
                      >
                        {COUNTRY_CODES.map(c => <option key={c.code} value={c.code}>{c.label}</option>)}
                      </select>
                      <input
                        value={form.whatsappNumber}
                        onChange={e => setForm(p => ({ ...p, whatsappNumber: e.target.value }))}
                        type="tel"
                        placeholder="3xx xxxxxxx"
                        className={`flex-1 ${eInputCls()}`}
                      />
                    </div>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <EField label="Mobile Number" icon={Phone}>
                      <input
                        value={form.phone}
                        onChange={e => setForm(p => ({ ...p, phone: e.target.value }))}
                        type="tel"
                        placeholder="+92 3xx xxxxxxx"
                        className={eInputCls()}
                      />
                    </EField>
                    <EField label="Email Address" icon={BadgeCheck}>
                      <input
                        value={form.email}
                        onChange={e => setForm(p => ({ ...p, email: e.target.value }))}
                        type="email"
                        placeholder="student@example.com"
                        className={eInputCls()}
                      />
                    </EField>
                  </div>
                  <EField label="Address" icon={MapPin}>
                    <textarea
                      value={form.currentAddress}
                      onChange={e => setForm(p => ({ ...p, currentAddress: e.target.value }))}
                      rows={2}
                      placeholder="Home / residential address"
                      className="w-full rounded-xl border-none bg-[#f1f5f9] px-4 py-3 pl-9 text-sm text-[#0f172a] placeholder:text-[#94a3b8] outline-none resize-none transition-all focus:bg-white focus:ring-2 focus:ring-[#16a34a]/25"
                    />
                  </EField>
                </div>
              </div>

              {/* ── Section 3: Institute Information ── */}
              <div className="rounded-2xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#faf5ff]">
                    <School className="h-4 w-4 text-[#9333ea]" />
                  </div>
                  <p className="font-semibold text-[#0f172a]">Institute Information</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <EField label="School / Institute Name" icon={School} className="sm:col-span-2">
                    <input
                      value={form.schoolName}
                      onChange={e => setForm(p => ({ ...p, schoolName: e.target.value }))}
                      placeholder="e.g. Al-Noor Institute"
                      className={eInputCls()}
                    />
                  </EField>
                  <EField label="Roll Number" icon={Hash}>
                    <input
                      value={form.rollNumber}
                      onChange={e => setForm(p => ({ ...p, rollNumber: e.target.value }))}
                      placeholder="Optional"
                      className={eInputCls()}
                    />
                  </EField>
                  <EField label="Join Date" icon={Calendar}>
                    <input
                      value={form.joinDate}
                      onChange={e => {
                        const nextJoin = e.target.value;
                        setForm(p => ({
                          ...p,
                          joinDate: nextJoin,
                          fromDate:
                            nextJoin && (!p.fromDate || p.fromDate === p.joinDate || p.fromDate.slice(0, 7) < nextJoin.slice(0, 7))
                              ? nextJoin
                              : p.fromDate,
                          feeDueDate:
                            nextJoin && (!p.feeDueDate || p.feeDueDate === p.joinDate || p.feeDueDate.slice(0, 7) < nextJoin.slice(0, 7))
                              ? nextJoin
                              : p.feeDueDate,
                        }));
                      }}
                      type="date"
                      className={eInputCls()}
                    />
                  </EField>
                  <div className="sm:col-span-2">
                    <label className={eLabelCls}>Class / Standard</label>
                    <EditClassDropdown
                      classes={classes}
                      value={form.classId}
                      onChange={id => setForm(p => ({ ...p, classId: id, extraClassIds: p.extraClassIds.filter(extraId => extraId !== id) }))}
                    />
                  </div>
                  <div className="sm:col-span-2 space-y-3">
                    {form.extraClassIds.map((classId, index) => (
                      <div key={index}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label className={eLabelCls}>Additional Class {index + 1}</label>
                          <button
                            type="button"
                            onClick={() => setForm(p => ({ ...p, extraClassIds: p.extraClassIds.filter((_, i) => i !== index) }))}
                            className="text-xs font-semibold text-[#ef4444] hover:text-[#b91c1c]"
                          >
                            Remove
                          </button>
                        </div>
                        <EditClassDropdown
                          classes={classes.filter(c => c.id !== form.classId && !form.extraClassIds.some((id, i) => id === c.id && i !== index))}
                          value={classId}
                          onChange={id => setForm(p => ({
                            ...p,
                            extraClassIds: p.extraClassIds.map((value, i) => i === index ? id : value)
                          }))}
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => setForm(p => ({ ...p, extraClassIds: [...p.extraClassIds, ''] }))}
                      className="inline-flex h-10 items-center justify-center rounded-xl bg-[#ecfdf5] px-4 text-sm font-semibold text-[#0f766e] transition hover:bg-[#d1fae5]"
                    >
                      + Add another class
                    </button>
                  </div>
                </div>
              </div>

              {/* ── Section 4: Fee Configuration ── */}
              <div className="rounded-2xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                <div className="mb-1 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fffbeb]">
                    <DollarSign className="h-4 w-4 text-[#d97706]" />
                  </div>
                  <p className="font-semibold text-[#0f172a]">Fee Configuration</p>
                </div>
                <p className="mb-4 text-xs text-[#94a3b8]">Fill fee amount to add a new fee record for this student.</p>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className={eLabelCls}>Fee Category</label>
                    <select
                      value={form.feeCategory}
                      onChange={e => setForm(p => ({ ...p, feeCategory: e.target.value }))}
                      className={`h-11 w-full rounded-xl border-none px-4 text-sm text-[#0f172a] outline-none transition-all bg-[#f1f5f9] focus:ring-2 focus:ring-[#16a34a]/25 focus:bg-white`}
                    >
                      <option value="">Select category</option>
                      {FEE_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={eLabelCls}>Fee Type</label>
                    <select
                      value={form.feeType}
                      onChange={e => setForm(p => ({ ...p, feeType: e.target.value }))}
                      className={`h-11 w-full rounded-xl border-none px-4 text-sm text-[#0f172a] outline-none transition-all bg-[#f1f5f9] focus:ring-2 focus:ring-[#16a34a]/25 focus:bg-white`}
                    >
                      <option value="">Select type</option>
                      {FEE_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  </div>
                  <EField label="Fee Title" className="sm:col-span-2">
                    <input
                      value={form.feeTitle}
                      onChange={e => setForm(p => ({ ...p, feeTitle: e.target.value }))}
                      placeholder="e.g. Monthly Tuition Fee – May"
                      className={eInputCls()}
                    />
                  </EField>
                  <div>
                    <label className={eLabelCls}>From Date</label>
                    <input
                      type="date" value={form.fromDate}
                      onChange={e => setForm(p => ({ ...p, fromDate: e.target.value }))}
                      className={eInputCls()}
                    />
                  </div>
                  <div>
                    <label className={eLabelCls}>To Date</label>
                    <input
                      type="date" value={form.toDate}
                      onChange={e => setForm(p => ({ ...p, toDate: e.target.value }))}
                      className={eInputCls()}
                    />
                  </div>
                  {/* Fee amount — highlighted */}
                  <div className="sm:col-span-2">
                    <label className={eLabelCls}>Fee Amount</label>
                    <div className="relative">
                      <DollarSign className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#16a34a]" />
                      <input
                        type="number" min={0} step="0.01"
                        value={form.feeAmount}
                        onChange={e => setForm(p => ({ ...p, feeAmount: e.target.value }))}
                        placeholder="0.00"
                        className="h-12 w-full rounded-xl border-none bg-[#f0fdf4] pl-9 pr-4 text-base font-semibold text-[#15803d] outline-none ring-2 ring-[#16a34a]/20 transition-all focus:bg-white focus:ring-[#16a34a]/40"
                      />
                    </div>
                  </div>
                  <EField label="Discount" icon={DollarSign}>
                    <input
                      type="number" min={0} step="0.01"
                      value={form.feeDiscount}
                      onChange={e => setForm(p => ({ ...p, feeDiscount: e.target.value }))}
                      placeholder="0.00"
                      className={eInputCls()}
                    />
                  </EField>
                  <div>
                    <label className={eLabelCls}>Due Date</label>
                    <input
                      type="date" value={form.feeDueDate}
                      onChange={e => setForm(p => ({ ...p, feeDueDate: e.target.value }))}
                      className={eInputCls()}
                    />
                  </div>
                </div>
                {form.extraClassIds.filter(Boolean).length > 0 && (
                  <div className="mt-4 space-y-2.5 rounded-xl border border-[#ccfbf1] bg-[#f0fdfa] p-3.5">
                    <p className="text-xs font-bold uppercase tracking-wider text-[#0f766e]">
                      Additional Program Fees ({form.extraClassIds.filter(Boolean).length})
                    </p>
                    <p className="text-[11px] text-[#475569]">
                      Set a separate monthly fee for each extra program to display separately in Finance.
                    </p>
                    {form.extraClassIds.filter(Boolean).map((extraId) => {
                      const cls = classes.find((c) => c.id === extraId);
                      const clsLabel = cls ? `${cls.name} ${cls.section}`.trim() : 'Additional Class';
                      const defaultTitle = `Monthly Tuition Fee - ${clsLabel}`;
                      const cur = extraClassFees[extraId] ?? { title: defaultTitle, amount: '' };
                      return (
                        <div key={extraId} className="grid gap-2.5 rounded-lg bg-white p-3 border border-[#d1fae5] sm:grid-cols-3">
                          <div className="sm:col-span-2">
                            <label className={eLabelCls}>{clsLabel} Fee Title</label>
                            <input
                              value={cur.title}
                              onChange={(e) =>
                                setExtraClassFees((prev) => ({
                                  ...prev,
                                  [extraId]: { ...cur, title: e.target.value }
                                }))
                              }
                              placeholder={defaultTitle}
                              className={eInputCls()}
                            />
                          </div>
                          <div>
                            <label className={eLabelCls}>Amount (PKR)</label>
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              value={cur.amount}
                              onChange={(e) =>
                                setExtraClassFees((prev) => ({
                                  ...prev,
                                  [extraId]: { ...cur, amount: e.target.value }
                                }))
                              }
                              placeholder="0"
                              className={eInputCls()}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
                {/* Payment toggles */}
                <div className="mt-4 space-y-3 rounded-xl bg-[#f8fafc] p-4">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-[#64748b]">Payment Options</p>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0f172a]">Partial Fee Supported</p>
                      <p className="text-xs text-[#94a3b8]">Allow student to pay in installments</p>
                    </div>
                    <EditToggle
                      checked={form.partialFeeSupported}
                      onChange={() => setForm(p => ({ ...p, partialFeeSupported: !p.partialFeeSupported }))}
                    />
                  </div>
                  <div className="h-px bg-[#e2e8f0]" />
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-[#0f172a]">Collect Fee On Month Start</p>
                      <p className="text-xs text-[#94a3b8]">Auto-generate fee record on 1st of each month</p>
                    </div>
                    <EditToggle
                      checked={form.collectOnMonthStart}
                      onChange={() => setForm(p => ({ ...p, collectOnMonthStart: !p.collectOnMonthStart }))}
                    />
                  </div>
                </div>
              </div>

              {/* ── Security ── */}
              <div className="rounded-2xl bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.06)]">
                <div className="mb-4 flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fff7ed]">
                    <Lock className="h-4 w-4 text-[#f59e0b]" />
                  </div>
                  <p className="font-semibold text-[#0f172a]">Security</p>
                </div>
                <div>
                  <label className={eLabelCls}>New Password</label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94a3b8]" />
                    <input
                      value={form.password}
                      onChange={e => setForm(p => ({ ...p, password: e.target.value }))}
                      type={showPassword ? 'text' : 'password'}
                      placeholder="Leave blank to keep current password"
                      className="h-11 w-full rounded-xl border-none bg-[#f1f5f9] pl-9 pr-16 text-sm text-[#0f172a] placeholder:text-[#94a3b8] outline-none transition-all focus:bg-white focus:ring-2 focus:ring-[#16a34a]/25"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(p => !p)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#94a3b8] transition hover:text-[#475569]"
                    >
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </div>
                  <p className="mt-1.5 text-xs text-[#94a3b8]">Minimum 6 characters if changing password.</p>
                </div>
              </div>

              {/* Error */}
              {message && !message.includes('updated') ? (
                <div className="rounded-xl bg-[#fef2f2] px-4 py-3 text-sm font-medium text-[#ef4444]">⚠ {message}</div>
              ) : null}

              {/* Footer */}
              <div className="flex gap-3 pt-1 pb-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="flex-1 rounded-xl border border-[#e2e8f0] py-2.5 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb]"
                >
                  Cancel
                </button>
                <button
                  disabled={saving}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-[#16a34a] to-[#15803d] py-2.5 text-sm font-bold text-white shadow-[0_4px_12px_rgba(22,163,74,0.3)] transition hover:shadow-[0_6px_16px_rgba(22,163,74,0.4)] disabled:opacity-60"
                >
                  {saving ? (
                    <>
                      <svg className="h-4 w-4 animate-spin" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
                      </svg>
                      Saving…
                    </>
                  ) : (
                    <>
                      <Check className="h-4 w-4" />
                      Save Changes
                    </>
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
