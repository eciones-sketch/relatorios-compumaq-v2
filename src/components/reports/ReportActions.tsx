'use client';

import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { exportReportPdf, ReportExportOptions, shareReportViaWhatsApp } from '@/lib/report-export';

interface ReportActionsProps {
  disabled?: boolean;
  companyName?: string;
  reportTitle: string;
  periodLabel?: string;
  fileName: string;
  whatsappMessage?: string;
  sections: ReportExportOptions['sections'];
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

export function ReportActions({
  disabled = false,
  companyName = 'Compumaq',
  reportTitle,
  periodLabel,
  fileName,
  whatsappMessage,
  sections,
}: ReportActionsProps) {
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sharing, setSharing] = useState(false);

  const options = useMemo<ReportExportOptions>(() => ({
    companyName,
    reportTitle,
    periodLabel,
    fileName: fileName.endsWith('.pdf') ? fileName : `${sanitizeFileName(fileName)}.pdf`,
    whatsappMessage: whatsappMessage ?? `Segue o relatório ${reportTitle}${periodLabel ? ` (${periodLabel})` : ''}.`,
    sections,
  }), [companyName, fileName, periodLabel, reportTitle, sections, whatsappMessage]);

  async function handleExportPdf() {
    setExportingPdf(true);
    try {
      await exportReportPdf(options);
    } finally {
      setExportingPdf(false);
    }
  }

  async function handleShareWhatsApp() {
    setSharing(true);
    try {
      await shareReportViaWhatsApp(options);
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-3">
      <Button onClick={handleExportPdf} disabled={disabled} loading={exportingPdf} variant="outline">
        Exportar PDF
      </Button>
      <Button onClick={handleShareWhatsApp} disabled={disabled} loading={sharing} variant="secondary">
        Enviar WhatsApp
      </Button>
    </div>
  );
}