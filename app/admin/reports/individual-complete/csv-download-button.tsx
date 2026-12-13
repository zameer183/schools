'use client';

import { FileText, Image as ImageIcon, MessageCircle } from 'lucide-react';
import { downloadReportImage, downloadReportPdf } from '@/lib/report-export';
import { cleanWhatsAppPhone, getStoredWhatsAppClientType, openWhatsAppDirect } from '@/lib/whatsapp-client';

type ReportRow = {
  date: string;
  attendance: string;
  sabqRange: string;
  sabqKaifiyat: string;
  sabqTajweed: string;
  sabqHifz: string;
  sabqiRange: string;
  sabqiKaifiyat: string;
  sabqiTajweed: string;
  sabqiHifz: string;
  manzilRange: string;
  manzilKaifiyat: string;
  manzilTajweed: string;
  manzilHifz: string;
  testExam: string;
};

type Props = {
  rows: ReportRow[];
  studentName: string;
  className: string;
  teacherName?: string;
  fromLabel: string;
  toLabel: string;
  whatsApp?: string | null;
  guardianPhone?: string | null;
  totalPresent?: number;
  totalAbsent?: number;
  totalLeave?: number;
  totalHoliday?: number;
};

const REPORT_COLUMNS = [
  'Date', 'Att.',
  'Sabaq', 'S.Kaif', 'T.G', 'H.G',
  'Sabqi', 'Sq.Kaif', 'T.G', 'H.G',
  'Manzil', 'M.Kaif', 'T.G', 'H.G',
  'Test / Exam'
];

export default function CsvDownloadButton({
  rows,
  studentName,
  className,
  teacherName = '-',
  fromLabel,
  toLabel,
  whatsApp,
  guardianPhone,
  totalPresent = 0,
  totalAbsent = 0,
  totalLeave = 0,
  totalHoliday = 0,
}: Props) {
  const safeStudent = studentName.replace(/\s+/g, '_');
  const safeFrom = fromLabel.replace(/\s+/g, '_');
  const fileNameBase = `complete_report_${safeStudent}_${safeFrom}`;

  const tableRows = rows.map((r) => [
    r.date, r.attendance,
    r.sabqRange, r.sabqKaifiyat, r.sabqTajweed, r.sabqHifz,
    r.sabqiRange, r.sabqiKaifiyat, r.sabqiTajweed, r.sabqiHifz,
    r.manzilRange, r.manzilKaifiyat, r.manzilTajweed, r.manzilHifz,
    r.testExam
  ]);

  const exportPayload = {
    title: 'Individual Complete Report',
    subtitle: `${fromLabel} to ${toLabel}`,
    meta: [
      { label: 'Student', value: studentName },
      { label: 'Class', value: className },
      { label: 'Teacher', value: teacherName },
      { label: 'Period', value: `${fromLabel} to ${toLabel}` },
      { label: 'Attendance', value: `P: ${totalPresent} | A: ${totalAbsent} | L: ${totalLeave} | H: ${totalHoliday}` },
    ],
    columns: REPORT_COLUMNS,
    rows: tableRows,
    fileNameBase,
    orientation: 'landscape' as const,
  };

  const phone = cleanWhatsAppPhone(whatsApp || guardianPhone);
  const hasPhone = phone.length >= 7;

  const handleWhatsAppShare = () => {
    if (!hasPhone) return;
    const latestWithData = [...rows].reverse().find((r) => r.sabqRange !== '-' || r.attendance !== '-');
    const summaryLines = [
      `📋 *Manarah Institute - Complete Report*`,
      `👤 *Student:* ${studentName}`,
      `🏫 *Class:* ${className}`,
      `👨‍🏫 *Teacher:* ${teacherName}`,
      `📅 *Period:* ${fromLabel} to ${toLabel}`,
      ``,
      `📊 *Attendance Summary:*`,
      `✅ Present: ${totalPresent} | ❌ Absent: ${totalAbsent} | 📝 Leave: ${totalLeave}`,
      ...(latestWithData
        ? [
            ``,
            `📖 *Latest Record (${latestWithData.date}):*`,
            `• Att: ${latestWithData.attendance}`,
            `• Sabaq: ${latestWithData.sabqRange} (${latestWithData.sabqKaifiyat})`,
            ...(latestWithData.sabqiRange !== '-' ? [`• Sabqi: ${latestWithData.sabqiRange}`] : []),
            ...(latestWithData.manzilRange !== '-' ? [`• Manzil: ${latestWithData.manzilRange}`] : []),
          ]
        : []),
    ];

    openWhatsAppDirect({
      phone,
      message: summaryLines.join('\n'),
      clientType: getStoredWhatsAppClientType(),
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => downloadReportPdf(exportPayload)}
        className="flex items-center gap-1.5 rounded-xl bg-[#1F5A5C] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2D7578] transition active:scale-[0.98]"
      >
        <FileText className="h-4 w-4" />
        PDF
      </button>
      <button
        type="button"
        onClick={() => downloadReportImage(exportPayload)}
        className="flex items-center gap-1.5 rounded-xl bg-[#334155] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1e293b] transition active:scale-[0.98]"
      >
        <ImageIcon className="h-4 w-4" />
        Image
      </button>
      <button
        type="button"
        onClick={handleWhatsAppShare}
        disabled={!hasPhone}
        title={hasPhone ? 'Send directly on WhatsApp' : 'No WhatsApp number on student profile'}
        className={`flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition active:scale-[0.98] ${
          hasPhone
            ? 'bg-[#25D366] text-white hover:bg-[#1da851]'
            : 'bg-[#f0f2f5] text-[#94a3b8] cursor-not-allowed'
        }`}
      >
        <MessageCircle className="h-4 w-4" />
        WhatsApp
      </button>
    </div>
  );
}
