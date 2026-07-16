'use client';

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface ReportExportColumn {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  format?: (value: unknown, row: Record<string, unknown>) => string;
}

export interface ReportExportSection {
  title?: string;
  columns: ReportExportColumn[];
  rows: Record<string, unknown>[];
}

export interface ReportExportOptions {
  companyName: string;
  reportTitle: string;
  periodLabel?: string;
  fileName: string;
  whatsappMessage: string;
  sections: ReportExportSection[];
}

function normalizeText(value: unknown) {
  if (value === null || value === undefined) return '';
  return String(value);
}

function buildBody(section: ReportExportSection) {
  return section.rows.map((row) =>
    section.columns.map((column) => {
      const value = row[column.key];
      return column.format ? column.format(value, row) : normalizeText(value);
    })
  );
}

function buildHead(section: ReportExportSection) {
  return [section.columns.map((column) => column.label)];
}

function buildColumnStyles(section: ReportExportSection) {
  return section.columns.reduce<Record<number, { halign: 'left' | 'center' | 'right' }>>((acc, column, index) => {
    acc[index] = { halign: column.align ?? 'left' };
    return acc;
  }, {});
}

export async function generateReportPdf(options: ReportExportOptions) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const generatedAt = new Date();

  doc.setFontSize(16);
  doc.text(options.companyName, 40, 40);
  doc.setFontSize(13);
  doc.text(options.reportTitle, 40, 62);
  doc.setFontSize(10);
  if (options.periodLabel) {
    doc.text(`Período: ${options.periodLabel}`, 40, 80);
  }
  doc.text(`Gerado em: ${generatedAt.toLocaleString('pt-BR')}`, 40, options.periodLabel ? 96 : 80);

  let startY = options.periodLabel ? 116 : 100;

  options.sections.forEach((section, index) => {
    if (section.title) {
      doc.setFontSize(11);
      doc.text(section.title, 40, startY);
      startY += 10;
    }

    autoTable(doc, {
      startY,
      head: buildHead(section),
      body: buildBody(section),
      styles: {
        fontSize: 7,
        cellPadding: 2,
        overflow: 'linebreak',
        lineWidth: 0.3,
      },
      headStyles: {
        fillColor: [31, 41, 55],
        textColor: [255, 255, 255],
        fontSize: 7,
        cellPadding: 2,
      },
      columnStyles: buildColumnStyles(section),
      margin: { left: 28, right: 28, bottom: 30 },
      pageBreak: 'auto',
      rowPageBreak: 'avoid',
      tableWidth: 'wrap',
      didDrawPage: () => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7);
        doc.text(
          `Página ${doc.getCurrentPageInfo().pageNumber}`,
          doc.internal.pageSize.getWidth() - 70,
          pageHeight - 16
        );
      },
    });

    startY = (doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY
      ? ((doc as jsPDF & { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? startY) + 24
      : startY + 24;

    if (index < options.sections.length - 1 && startY > doc.internal.pageSize.getHeight() - 120) {
      doc.addPage();
      startY = 40;
    }
  });

  const blob = doc.output('blob');
  return { blob, fileName: options.fileName };
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function sanitizeCsvValue(value: unknown) {
  if (value === null || value === undefined) return '';
  let text = String(value).replace(/"/g, '""');
  if (text.includes(';') || text.includes('"') || text.includes('\n') || text.includes('\r')) {
    text = `"${text}"`;
  }
  return text;
}

function buildCsvContent(sections: ReportExportSection[]) {
  const lines: string[] = [];
  for (const section of sections) {
    if (section.title) {
      lines.push(section.title);
    }
    lines.push(section.columns.map((column) => sanitizeCsvValue(column.label)).join(';'));
    for (const row of section.rows) {
      lines.push(
        section.columns
          .map((column) => {
            const value = row[column.key];
            return sanitizeCsvValue(column.format ? column.format(value, row) : value);
          })
          .join(';')
      );
    }
    lines.push('');
  }
  return lines.join('\r\n');
}

function sanitizeFileName(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9-_]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}

export async function exportReportCsv(options: Omit<ReportExportOptions, 'fileName' | 'whatsappMessage'> & { fileName?: string }) {
  const content = buildCsvContent(options.sections);
  const bom = '\uFEFF';
  const blob = new Blob([bom + content], { type: 'text/csv;charset=utf-8;' });
  const fileName = options.fileName?.endsWith('.csv') ? options.fileName : `${sanitizeFileName(options.fileName || options.reportTitle)}.csv`;
  downloadBlob(blob, fileName);
}

export async function shareReportViaWhatsApp(options: ReportExportOptions) {
  const { blob, fileName } = await generateReportPdf(options);
  const file = new File([blob], fileName, { type: 'application/pdf' });

  if (
    typeof navigator !== 'undefined' &&
    'share' in navigator &&
    'canShare' in navigator &&
    navigator.canShare?.({ files: [file] })
  ) {
    await navigator.share({
      title: options.reportTitle,
      text: options.whatsappMessage,
      files: [file],
    });
    return;
  }

  downloadBlob(blob, fileName);
  window.open(`https://wa.me/?text=${encodeURIComponent(options.whatsappMessage)}`, '_blank', 'noopener,noreferrer');
}

export async function exportReportPdf(options: ReportExportOptions) {
  const { blob, fileName } = await generateReportPdf(options);
  downloadBlob(blob, fileName);
}