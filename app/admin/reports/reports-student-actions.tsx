'use client';

import { Link as LinkIcon, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { cleanWhatsAppPhone, getStoredWhatsAppClientType, openWhatsAppDirect } from '@/lib/whatsapp-client';

export function StudentReportActions({
  studentId,
  whatsApp,
  guardianPhone,
  studentName,
  className,
  pendingCount,
  overdueCount
}: {
  studentId: string;
  whatsApp: string | null;
  guardianPhone: string | null;
  studentName: string;
  className: string;
  pendingCount: number;
  overdueCount: number;
}) {
  const waPhone = cleanWhatsAppPhone(whatsApp?.trim() || guardianPhone?.trim());
  const hasWaPhone = waPhone.length >= 7;

  const handleShare = () => {
    if (!hasWaPhone) return;
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://schools-two.vercel.app';
    const message = `📋 Report for ${studentName} (${className})\n⏳ Pending: ${pendingCount} fee(s) | 🔴 Overdue: ${overdueCount}\n👉 View full report: ${origin}/admin/reports/students/${studentId}`;
    openWhatsAppDirect({
      phone: waPhone,
      message,
      clientType: getStoredWhatsAppClientType(),
    });
  };

  return (
    <div className="flex gap-1.5">
      <Link
        href={`/admin/reports/students/${studentId}`}
        className="h-11 flex-1 sm:flex-none flex items-center justify-center gap-1 rounded-xl bg-gradient-to-br from-[#1F5A5C] to-[#1b5e62] px-2 text-xs font-semibold text-white hover:scale-105 active:scale-[0.98] transition-all"
        title="View full report"
      >
        <LinkIcon className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">View</span>
      </Link>
      <button
        onClick={handleShare}
        disabled={!hasWaPhone}
        title={hasWaPhone ? 'Share via WhatsApp' : 'No WhatsApp number'}
        className={`h-11 flex-1 sm:flex-none flex items-center justify-center gap-1 rounded-xl px-2 text-xs font-semibold transition-all ${
          hasWaPhone
            ? 'bg-[#25d366] text-white hover:scale-105 active:scale-[0.98]'
            : 'bg-[#f0f2f5] text-[#64748b] cursor-not-allowed opacity-60'
        }`}
      >
        <MessageCircle className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Share</span>
      </button>
    </div>
  );
}
