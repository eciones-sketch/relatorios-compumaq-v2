'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Select } from '@/components/ui/Select';
import { useReportExport } from '@/hooks/useReportExport';

function fmt(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function today() { return new Date().toISOString().split('T')[0]; }
function firstDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }
function fmtDate(v: string | null) { return v ? new Date(v).toLocaleDateString('pt-BR') : '-'; }

interface FormaPagto {
  codigo: string;
  descricao: string;
}

interface NotaCliente {
  numeroNota: number;
  clienteNome: string;
  totalCusto: number;
  totalTabela: number;
  dataEmissao: string | null;
  vencimento: string | null;
}

interface GrupoCliente {
  clienteCodigo: string;
  clienteNome: string;
  subtotal: number;
  subtotalCusto: number;
  notas: NotaCliente[];
}

export default function VendasClienteFormaPagtoPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [formaPagto, setFormaPagto] = useState('');
  const [formas, setFormas] = useState<FormaPagto[]>([]);
  const [grupos, setGrupos] = useState<GrupoCliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingFormas, setLoadingFormas] = useState(true);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ total: 0, totalCusto: 0, count: 0, clientes: 0 });

  useEffect(() => {
    async function fetchFormas() {
      try {
        const res = await fetch('/api/relatorios/formas-pagamento');
        if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
        const json = await res.json();
        setFormas(json.rows || []);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Erro ao carregar formas de pagamento');
      } finally {
        setLoadingFormas(false);
      }
    }
    fetchFormas();
  }, []);

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate });
      if (formaPagto) params.set('formaPagto', formaPagto);
      const res = await fetch(`/api/relatorios/vendas-cliente-formapagto?${params.toString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setGrupos(json.grupos || []);
      setTotals(json.totals || { total: 0, totalCusto: 0, count: 0, clientes: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => grupos.flatMap((grupo) => grupo.notas.map((nota) => ({
    clienteNome: grupo.clienteNome,
    numeroNota: nota.numeroNota,
    dataEmissao: nota.dataEmissao,
    vencimento: nota.vencimento,
    totalCusto: nota.totalCusto,
    totalTabela: nota.totalTabela,
  }))), [grupos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Vendas por Cliente e Forma de Pagamento',
    period: periodLabel,
    fileName: 'vendas-cliente-formapagto',
    columns: [
      { key: 'clienteNome', label: 'Cliente' },
      { key: 'numeroNota', label: 'Nota' },
      { key: 'dataEmissao', label: 'Emissão', format: (v) => fmtDate(v as string | null) },
      { key: 'vencimento', label: 'Vencimento', format: (v) => fmtDate(v as string | null) },
      { key: 'totalCusto', label: 'Custo', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'totalTabela', label: 'Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Vendas por Cliente e Forma de Pagamento</h1>
      <div className="grid gap-3 mb-6 sm:grid-cols-4">
        <DateInput label="Início" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Fim" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <Select
          label="Forma de pagamento"
          value={formaPagto}
          onChange={e => setFormaPagto(e.target.value)}
          options={formas.map((forma) => ({ value: forma.codigo, label: forma.descricao }))}
          placeholder={loadingFormas ? 'Carregando...' : 'Todas'}
        />
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.count > 0 && (
        <div className="grid gap-4 sm:grid-cols-4 mb-6">
          <Card variant="success"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.total)}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Total Custo</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalCusto)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Notas</p><p className="text-xl font-semibold text-white mt-1">{totals.count}</p></Card>
          <Card variant="default"><p className="text-sm text-gray-400">Clientes</p><p className="text-xl font-semibold text-white mt-1">{totals.clientes}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && grupos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar vendas por cliente e forma de pagamento.</p></Card>
        )}
        {grupos.map((grupo) => (
          <Card key={`${grupo.clienteCodigo}-${grupo.clienteNome}`} title={`${grupo.clienteNome} (${grupo.clienteCodigo || 'sem código'})`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                    <th className="px-3 py-2 text-left">Nota</th>
                    <th className="px-3 py-2 text-left">Cliente</th>
                    <th className="px-3 py-2 text-left">Emissão</th>
                    <th className="px-3 py-2 text-left">Vencimento</th>
                    <th className="px-3 py-2 text-right">Custo</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.notas.map((nota, index) => (
                    <tr key={`${grupo.clienteCodigo}-${nota.numeroNota}-${index}`} className="border-b border-gray-800 text-gray-300">
                      <td className="px-3 py-2">{nota.numeroNota}</td>
                      <td className="px-3 py-2">{nota.clienteNome}</td>
                      <td className="px-3 py-2">{fmtDate(nota.dataEmissao)}</td>
                      <td className="px-3 py-2">{fmtDate(nota.vencimento)}</td>
                      <td className="px-3 py-2 text-right">{fmt(nota.totalCusto)}</td>
                      <td className="px-3 py-2 text-right">{fmt(nota.totalTabela)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-col sm:flex-row sm:justify-end gap-2">
              <div className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
                Subtotal custo: <span className="font-semibold">{fmt(grupo.subtotalCusto)}</span>
              </div>
              <div className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
                Subtotal cliente: <span className="font-semibold">{fmt(grupo.subtotal)}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}