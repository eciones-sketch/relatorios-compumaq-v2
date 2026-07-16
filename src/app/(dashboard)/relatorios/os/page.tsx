'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { DataTable } from '@/components/ui/DataTable';
import { useReportExport } from '@/hooks/useReportExport';

function fmt(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function today() { return new Date().toISOString().split('T')[0]; }
function firstDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }

export default function OSPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [data, setData] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ total: 0, count: 0 });

  async function fetch_data() {
    setLoading(true); setError('');
    try {
      const res = await fetch(`/api/relatorios/os?startDate=${startDate}&endDate=${endDate}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setData(json.rows || []);
      setTotals(json.totals || { total: 0, count: 0 });
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); }
    finally { setLoading(false); }
  }

  const columns = [
    { key: 'NUMERO', label: 'OS' },
    { key: 'DATA', label: 'Data', render: (v: unknown) => v ? new Date(String(v)).toLocaleDateString('pt-BR') : '' },
    { key: 'CLIENTE', label: 'Cliente' },
    { key: 'DESCRICAO', label: 'Descrição' },
    { key: 'TOTAL', label: 'Total', align: 'right' as const, render: (v: unknown) => fmt(Number(v || 0)) },
  ];

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Ordens de Serviço',
    period: periodLabel,
    fileName: 'ordens-servico',
    columns: [
      { key: 'NUMERO', label: 'OS' },
      { key: 'DATA', label: 'Data', format: (v) => v ? new Date(String(v)).toLocaleDateString('pt-BR') : '' },
      { key: 'CLIENTE', label: 'Cliente' },
      { key: 'DESCRICAO', label: 'Descrição' },
      { key: 'TOTAL', label: 'Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Ordens de Serviço</h1>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <DateInput label="Início" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Fim" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="flex items-end gap-3"><Button onClick={fetch_data} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={data.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={data.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.count > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <Card variant="info"><p className="text-sm text-gray-400">Total</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.total)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Quantidade</p><p className="text-xl font-semibold text-white mt-1">{totals.count} OS</p></Card>
        </div>
      )}
      <Card><DataTable columns={columns} data={data} loading={loading} emptyMessage="Clique em Consultar para buscar ordens de serviço" /></Card>
    </div>
  );
}