'use client';

import { useMemo, useState } from 'react';
import { exportReportPdf, shareReportViaWhatsApp, exportReportCsv, type ReportExportColumn, type ReportExportSection } from '@/lib/report-export';

interface UseReportExportOptions<TData> {
  companyName?: string;
  title: string;
  period?: string;
  fileName?: string;
  columns: ReportExportColumn[];
  data: TData[];
  sectionTitle?: string;
  whatsappMessage?: string;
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

export function useReportExport<TData extends Record<string, unknown>>({
  companyName = 'Compumaq',
  title,
  period,
  fileName,
  columns,
  data,
  sectionTitle,
  whatsappMessage,
}: UseReportExportOptions<TData>) {
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sharingWhatsApp, setSharingWhatsApp] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const sections = useMemo<ReportExportSection[]>(() => [
    {
      title: sectionTitle,
      columns,
      rows: data,
    },
  ], [columns, data, sectionTitle]);

  const options = useMemo(() => ({
    companyName,
    reportTitle: title,
    periodLabel: period,
    fileName: fileName?.endsWith('.pdf') ? fileName : `${sanitizeFileName(fileName || title)}.pdf`,
    whatsappMessage: whatsappMessage ?? `Segue o relatório ${title}${period ? ` (${period})` : ''}.`,
    sections,
  }), [companyName, fileName, period, sections, title, whatsappMessage]);

  async function exportPDF() {
    setExportingPdf(true);
    try {
      await exportReportPdf(options);
    } finally {
      setExportingPdf(false);
    }
  }

  async function shareWhatsApp() {
    setSharingWhatsApp(true);
    try {
      await shareReportViaWhatsApp(options);
    } finally {
      setSharingWhatsApp(false);
    }
  }

  async function exportExcel() {
    setExportingExcel(true);
    try {
      await exportReportCsv({
        companyName,
        reportTitle: title,
        fileName: `${sanitizeFileName(fileName || title)}.csv`,
        sections,
      });
    } finally {
      setExportingExcel(false);
    }
  }

  return {
    exportPDF,
    shareWhatsApp,
    exportExcel,
    exportingPdf,
    sharingWhatsApp,
    exportingExcel,
  };
}