'use client';

import { FileDown, ImageDown, MessageCircle, Printer } from 'lucide-react';
import { cleanWhatsAppPhone, getStoredWhatsAppClientType, openWhatsAppDirect } from '@/lib/whatsapp-client';
import { downloadReportImage, downloadReportPdf, type ReportExportOptions } from '@/lib/report-export';

export function StudentReportDetailActions({
  studentId,
  whatsApp,
  guardianPhone,
  studentName,
  className,
  admissionNo,
  pendingCount,
  overdueCount,
  paidCount,
  totalCollected,
  presentCount,
  absentCount,
  lateCount,
  latestLesson,
  latestTajweeditotal,
  latestHifzTotal,
  examCount
}: {
  studentId: string;
  whatsApp: string | null;
  guardianPhone: string | null;
  studentName: string;
  className: string;
  admissionNo: string;
  pendingCount: number;
  overdueCount: number;
  paidCount: number;
  totalCollected: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  latestLesson: string;
  latestTajweeditotal: number;
  latestHifzTotal: number;
  examCount: number;
}) {
  const waPhone = cleanWhatsAppPhone(whatsApp?.trim() || guardianPhone?.trim());
  const hasWaPhone = waPhone.length >= 7;

  const handlePrint = () => {
    window.print();
  };

  const handleShare = () => {
    if (!hasWaPhone) return;
    const message = `📋 Student Report — ${studentName}
🏫 Class: ${className} | Admission: ${admissionNo}

💰 Fees:
  ✅ Paid: ${paidCount} | ⏳ Pending: ${pendingCount} | 🔴 Overdue: ${overdueCount}
  Total Collected: ₨ ${totalCollected.toLocaleString('en-PK')}

📅 Attendance (last 30 days):
  Present: ${presentCount} | Absent: ${absentCount} | Late: ${lateCount}

📖 Hifz: ${latestLesson}
  Tajweedi: ${latestTajweeditotal} mistakes | Hifz: ${latestHifzTotal} mistakes

📊 Exam Results: ${examCount} recorded`;

    openWhatsAppDirect({
      phone: waPhone,
      message,
      clientType: getStoredWhatsAppClientType(),
    });
  };

  const exportPayload: ReportExportOptions = {
    title: `Student Report - ${studentName}`,
    subtitle: `${className} | Admission: ${admissionNo}`,
    meta: [
      { label: 'Student', value: studentName },
      { label: 'Class', value: className },
      { label: 'Admission No', value: admissionNo },
      { label: 'Collected', value: `Rs. ${totalCollected.toLocaleString('en-PK')}` },
    ],
    columns: ['Section', 'Metric', 'Details'],
    rows: [
      ['Fees', 'Paid / Pending / Overdue', `${paidCount} Paid | ${pendingCount} Pending | ${overdueCount} Overdue`],
      ['Fees', 'Total Collected', `Rs. ${totalCollected.toLocaleString('en-PK')}`],
      ['Attendance (30d)', 'Present / Absent / Late', `${presentCount} Present | ${absentCount} Absent | ${lateCount} Late`],
      ['Hifz / Progress', 'Latest Lesson', latestLesson],
      ['Hifz / Progress', 'Mistakes', `Tajweedi: ${latestTajweeditotal} | Hifz: ${latestHifzTotal}`],
      ['Exams', 'Recorded Results', `${examCount} recorded`],
    ],
    fileNameBase: `student-report-${studentName}-${admissionNo || studentId}`.toLowerCase().replace(/\s+/g, '-'),
    orientation: 'portrait',
  };

  return (
    <div className="flex flex-wrap gap-2">
      <button
        onClick={handlePrint}
        className="h-11 flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-br from-[#1F5A5C] to-[#2D7578] px-3 text-xs font-semibold text-white hover:scale-105 active:scale-[0.98] transition-all print:hidden"
        title="Print report"
      >
        <Printer className="h-4 w-4" />
        <span className="hidden sm:inline">Print</span>
      </button>
      <button
        type="button"
        onClick={() => downloadReportPdf(exportPayload)}
        className="h-11 flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-[#f0f2f5] px-3 text-xs font-semibold text-[#1F5A5C] hover:bg-[#e8ecf0] active:scale-[0.98] transition-all print:hidden"
        title="Download PDF"
      >
        <FileDown className="h-4 w-4" />
        <span className="hidden sm:inline">PDF</span>
      </button>
      <button
        type="button"
        onClick={() => downloadReportImage(exportPayload)}
        className="h-11 flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-[#f0f2f5] px-3 text-xs font-semibold text-[#1F5A5C] hover:bg-[#e8ecf0] active:scale-[0.98] transition-all print:hidden"
        title="Download Image (PNG)"
      >
        <ImageDown className="h-4 w-4" />
        <span className="hidden sm:inline">Image</span>
      </button>
      <button
        onClick={handleShare}
        disabled={!hasWaPhone}
        title={hasWaPhone ? 'Share via WhatsApp' : 'No WhatsApp number'}
        className={`h-11 flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-all print:hidden ${
          hasWaPhone
            ? 'bg-[#25d366] text-white hover:scale-105 active:scale-[0.98]'
            : 'bg-[#f0f2f5] text-[#64748b] cursor-not-allowed opacity-60'
        }`}
      >
        <MessageCircle className="h-4 w-4" />
        <span className="hidden sm:inline">Share</span>
      </button>
    </div>
  );
}
