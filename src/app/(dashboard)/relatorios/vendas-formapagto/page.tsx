'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { useReportExport } from '@/hooks/useReportExport';

function fmt(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function today() { return new Date().toISOString().split('T')[0]; }
function firstDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }
function fmtDate(v: string | null) { return v ? new Date(v).toLocaleDateString('pt-BR') : '-'; }

interface VendaFormaPagto {
  numeroNota: number;
  dataEmissao: string | null;
  clienteNome: string;
  totalTabela: number;
}

interface GrupoFormaPagto {
  formaPagtoCodigo: string;
  formaPagtoDescricao: string;
  subtotal: number;
  vendas: VendaFormaPagto[];
}

export default function VendasFormaPagtoPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [grupos, setGrupos] = useState<GrupoFormaPagto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ total: 0, count: 0, formas: 0 });

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/relatorios/vendas-formapagto?startDate=${startDate}&endDate=${endDate}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setGrupos(json.grupos || []);
      setTotals(json.totals || { total: 0, count: 0, formas: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => grupos.flatMap((grupo) => grupo.vendas.map((venda) => ({
    formaPagtoDescricao: grupo.formaPagtoDescricao,
    numeroNota: venda.numeroNota,
    dataEmissao: venda.dataEmissao,
    clienteNome: venda.clienteNome,
    totalTabela: venda.totalTabela,
  }))), [grupos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Vendas por Forma de Pagamento',
    period: periodLabel,
    fileName: 'vendas-formapagto',
    columns: [
      { key: 'formaPagtoDescricao', label: 'Forma de Pagamento' },
      { key: 'numeroNota', label: 'Nota' },
      { key: 'dataEmissao', label: 'Data', format: (v) => fmtDate(v as string | null) },
      { key: 'clienteNome', label: 'Cliente' },
      { key: 'totalTabela', label: 'Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Vendas por Forma de Pagamento</h1>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <DateInput label="Início" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Fim" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.count > 0 && (
        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <Card variant="success"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.total)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Vendas</p><p className="text-xl font-semibold text-white mt-1">{totals.count}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Formas</p><p className="text-xl font-semibold text-white mt-1">{totals.formas}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && grupos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar vendas por forma de pagamento.</p></Card>
        )}
        {grupos.map((grupo) => (
          <Card key={`${grupo.formaPagtoCodigo}-${grupo.formaPagtoDescricao}`} title={grupo.formaPagtoDescricao}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                    <th className="px-3 py-2 text-left">Nota</th>
                    <th className="px-3 py-2 text-left">Data</th>
                    <th className="px-3 py-2 text-left">Cliente</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.vendas.map((venda, index) => (
                    <tr key={`${grupo.formaPagtoCodigo}-${venda.numeroNota}-${index}`} className="border-b border-gray-800 text-gray-300">
                      <td className="px-3 py-2">{venda.numeroNota}</td>
                      <td className="px-3 py-2">{fmtDate(venda.dataEmissao)}</td>
                      <td className="px-3 py-2">{venda.clienteNome}</td>
                      <td className="px-3 py-2 text-right">{fmt(venda.totalTabela)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end">
              <div className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
                Subtotal da forma: <span className="font-semibold">{fmt(grupo.subtotal)}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}