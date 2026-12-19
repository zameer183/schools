'use client';

import { FileDown, ImageDown } from 'lucide-react';
import { downloadReportImage, downloadReportPdf, type ReportExportOptions } from '@/lib/report-export';

export function ReportExportButtons({ payload }: { payload: ReportExportOptions }) {
  return (
    <div className="inline-flex flex-wrap items-center gap-2 print:hidden">
      <button
        type="button"
        onClick={() => downloadReportPdf(payload)}
        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-gradient-to-br from-[#1F5A5C] to-[#2D7578] px-3.5 text-xs font-semibold text-white shadow-sm hover:opacity-95 active:scale-[0.98] transition-all"
        title="Download report as PDF"
      >
        <FileDown className="h-4 w-4" />
        <span>Download PDF</span>
      </button>
      <button
        type="button"
        onClick={() => downloadReportImage(payload)}
        className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#f0f2f5] px-3.5 text-xs font-semibold text-[#1F5A5C] hover:bg-[#e2e8f0] active:scale-[0.98] transition-all"
        title="Download report as Image (PNG)"
      >
        <ImageDown className="h-4 w-4" />
        <span>Download Image</span>
      </button>
    </div>
  );
}
