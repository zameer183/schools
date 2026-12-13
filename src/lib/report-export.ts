'use client';

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export type ReportExportOptions = {
  title: string;
  subtitle?: string;
  meta: Array<{ label: string; value: string }>;
  columns: string[];
  rows: string[][];
  fileNameBase: string;
  orientation?: 'portrait' | 'landscape';
};

/**
 * Generate and download a styled A4 PDF report using jsPDF + autoTable.
 */
export function downloadReportPdf({
  title,
  subtitle,
  meta,
  columns,
  rows,
  fileNameBase,
  orientation = 'portrait',
}: ReportExportOptions): void {
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Branded header bar
  doc.setFillColor(31, 90, 92); // #1F5A5C
  doc.rect(0, 0, pageWidth, 64, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Manarah Institute', 32, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.text(title, 32, 46);

  if (subtitle) {
    doc.setFontSize(9);
    doc.text(subtitle, pageWidth - 32, 46, { align: 'right' });
  }

  // Metadata grid
  let cursorY = 82;
  doc.setTextColor(15, 23, 42);
  doc.setFontSize(9.5);
  const colCount = orientation === 'landscape' ? 3 : 2;
  const colWidth = (pageWidth - 64) / colCount;

  meta.forEach((item, index) => {
    const col = index % colCount;
    const row = Math.floor(index / colCount);
    const x = 32 + col * colWidth;
    const y = cursorY + row * 16;
    doc.setFont('helvetica', 'bold');
    doc.text(`${item.label}: `, x, y);
    const labelW = doc.getTextWidth(`${item.label}: `);
    doc.setFont('helvetica', 'normal');
    doc.text(String(item.value || '-'), x + labelW, y);
  });

  const metaRows = Math.ceil(meta.length / colCount);
  cursorY += metaRows * 16 + 10;

  autoTable(doc, {
    startY: cursorY,
    head: [columns],
    body: rows,
    theme: 'grid',
    margin: { left: 24, right: 24, bottom: 28 },
    styles: {
      fontSize: orientation === 'landscape' ? 7.5 : 8.5,
      cellPadding: 4,
      textColor: [30, 41, 59],
      lineColor: [226, 232, 240],
      lineWidth: 0.5,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [31, 90, 92],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'left',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
  });

  doc.save(`${fileNameBase}.pdf`);
}

/**
 * Render the report cleanly onto a high-DPI HTML5 Canvas and download as PNG image.
 */
export function downloadReportImage({
  title,
  subtitle,
  meta,
  columns,
  rows,
  fileNameBase,
  orientation = 'portrait',
}: ReportExportOptions): void {
  const scale = 2;
  const width = orientation === 'landscape' ? 1400 : 1000;
  const padding = 36;
  const contentWidth = width - padding * 2;
  const colWidths = computeColumnWidths(columns, rows, contentWidth);

  const headerHeight = 90;
  const metaCols = orientation === 'landscape' ? 3 : 2;
  const metaRowsCount = Math.ceil(meta.length / metaCols);
  const metaHeight = metaRowsCount * 24 + 24;
  const tableHeaderHeight = 36;
  const rowHeight = 30;
  const maxRows = Math.min(rows.length, 60);
  const footerHeight = 40;
  const height = headerHeight + metaHeight + tableHeaderHeight + maxRows * rowHeight + footerHeight + padding;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.scale(scale, scale);

  // White background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Top header bar
  ctx.fillStyle = '#1F5A5C';
  ctx.fillRect(0, 0, width, headerHeight);

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px sans-serif';
  ctx.fillText('Manarah Institute', padding, 38);

  ctx.font = '600 15px sans-serif';
  ctx.fillStyle = '#d1fae5';
  ctx.fillText(title, padding, 66);

  if (subtitle) {
    ctx.textAlign = 'right';
    ctx.font = '500 13px sans-serif';
    ctx.fillStyle = '#e2e8f0';
    ctx.fillText(subtitle, width - padding, 66);
    ctx.textAlign = 'left';
  }

  // Metadata box
  let y = headerHeight + 16;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(padding, y, contentWidth, metaRowsCount * 24 + 14);
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.strokeRect(padding, y, contentWidth, metaRowsCount * 24 + 14);

  const metaColWidth = (contentWidth - 24) / metaCols;
  meta.forEach((item, index) => {
    const col = index % metaCols;
    const row = Math.floor(index / metaCols);
    const mx = padding + 12 + col * metaColWidth;
    const my = y + 22 + row * 24;
    ctx.font = 'bold 12px sans-serif';
    ctx.fillStyle = '#475569';
    const labelText = `${item.label}: `;
    ctx.fillText(labelText, mx, my);
    const lw = ctx.measureText(labelText).width;
    ctx.font = '600 12px sans-serif';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(truncateCanvasText(ctx, String(item.value || '-'), metaColWidth - lw - 10), mx + lw, my);
  });

  y += metaRowsCount * 24 + 28;

  // Table header
  ctx.fillStyle = '#1F5A5C';
  ctx.fillRect(padding, y, contentWidth, tableHeaderHeight);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px sans-serif';

  let x = padding;
  columns.forEach((col, i) => {
    const w = colWidths[i];
    ctx.fillText(truncateCanvasText(ctx, col, w - 10), x + 6, y + 22);
    x += w;
  });

  y += tableHeaderHeight;

  // Table rows
  for (let rIdx = 0; rIdx < maxRows; rIdx++) {
    const row = rows[rIdx];
    ctx.fillStyle = rIdx % 2 === 0 ? '#ffffff' : '#f8fafc';
    ctx.fillRect(padding, y, contentWidth, rowHeight);

    ctx.strokeStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(padding, y + rowHeight);
    ctx.lineTo(padding + contentWidth, y + rowHeight);
    ctx.stroke();

    x = padding;
    ctx.font = '500 11px sans-serif';
    row.forEach((cell, cIdx) => {
      const w = colWidths[cIdx];
      const text = String(cell ?? '-');
      ctx.fillStyle = getCellColor(text);
      ctx.fillText(truncateCanvasText(ctx, text, w - 10), x + 6, y + 19);
      x += w;
    });

    y += rowHeight;
  }

  // Footer
  ctx.fillStyle = '#64748b';
  ctx.font = '500 11px sans-serif';
  ctx.fillText(`Generated by Manarah Institute · ${new Date().toLocaleDateString('en-GB')}`, padding, y + 24);

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileNameBase}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

function getCellColor(text: string): string {
  const trimmed = text.trim();
  if (trimmed === 'P' || trimmed === 'PRESENT') return '#15803d';
  if (trimmed === 'A' || trimmed === 'ABSENT') return '#b91c1c';
  if (trimmed === 'L' || trimmed === 'EXCUSED') return '#1d4ed8';
  if (trimmed === 'LATE') return '#b45309';
  return '#1e293b';
}

function truncateCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 8) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + '…').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '…';
}

function computeColumnWidths(columns: string[], rows: string[][], totalWidth: number): number[] {
  const weights = columns.map((col, idx) => {
    let maxLen = col.length;
    for (let r = 0; r < Math.min(rows.length, 25); r++) {
      const len = String(rows[r]?.[idx] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return Math.min(Math.max(maxLen, 3), 24);
  });
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return weights.map((w) => (w / sum) * totalWidth);
}
