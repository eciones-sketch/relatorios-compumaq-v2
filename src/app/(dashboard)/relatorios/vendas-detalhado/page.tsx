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

interface ItemVenda {
  numeroNota: number;
  produtoCodigo: number;
  produtoDescricao: string;
  custo: number;
  preco: number;
  quantidade: number;
  valorTotal: number;
}

interface GrupoCliente {
  clienteCodigo: string;
  clienteNome: string;
  subtotal: number;
  itens: ItemVenda[];
}

export default function VendasDetalhadoPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [grupos, setGrupos] = useState<GrupoCliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ total: 0, count: 0, clientes: 0 });

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/relatorios/vendas-detalhado?startDate=${startDate}&endDate=${endDate}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setGrupos(json.grupos || []);
      setTotals(json.totals || { total: 0, count: 0, clientes: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => grupos.flatMap((grupo) => grupo.itens.map((item) => ({
    clienteNome: grupo.clienteNome,
    numeroNota: item.numeroNota,
    produtoCodigo: item.produtoCodigo,
    produtoDescricao: item.produtoDescricao,
    custo: item.custo,
    preco: item.preco,
    quantidade: item.quantidade,
    valorTotal: item.valorTotal,
  }))), [grupos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Vendas Detalhado por Cliente',
    period: periodLabel,
    fileName: 'vendas-detalhado',
    columns: [
      { key: 'clienteNome', label: 'Cliente' },
      { key: 'numeroNota', label: 'Nota' },
      { key: 'produtoCodigo', label: 'Produto' },
      { key: 'produtoDescricao', label: 'Descrição' },
      { key: 'custo', label: 'Custo', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'preco', label: 'Preço', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'quantidade', label: 'Qtd.', align: 'right', format: (v) => String(v ?? '') },
      { key: 'valorTotal', label: 'Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Vendas Detalhado por Cliente</h1>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <DateInput label="Início" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Fim" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.count > 0 && (
        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <Card variant="success"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.total)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Itens</p><p className="text-xl font-semibold text-white mt-1">{totals.count}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Clientes</p><p className="text-xl font-semibold text-white mt-1">{totals.clientes}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && grupos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar vendas detalhadas.</p></Card>
        )}
        {grupos.map((grupo) => (
          <Card key={`${grupo.clienteCodigo}-${grupo.clienteNome}`} title={`${grupo.clienteNome} (${grupo.clienteCodigo || 'sem código'})`}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                    <th className="px-3 py-2 text-left">Nota</th>
                    <th className="px-3 py-2 text-left">Produto</th>
                    <th className="px-3 py-2 text-left">Descrição</th>
                    <th className="px-3 py-2 text-right">Custo</th>
                    <th className="px-3 py-2 text-right">Preço</th>
                    <th className="px-3 py-2 text-right">Qtd.</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.itens.map((item, index) => (
                    <tr key={`${item.numeroNota}-${item.produtoCodigo}-${index}`} className="border-b border-gray-800 text-gray-300">
                      <td className="px-3 py-2">{item.numeroNota}</td>
                      <td className="px-3 py-2">{item.produtoCodigo}</td>
                      <td className="px-3 py-2">{item.produtoDescricao}</td>
                      <td className="px-3 py-2 text-right">{fmt(item.custo)}</td>
                      <td className="px-3 py-2 text-right">{fmt(item.preco)}</td>
                      <td className="px-3 py-2 text-right">{item.quantidade}</td>
                      <td className="px-3 py-2 text-right">{fmt(item.valorTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end">
              <div className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
                Subtotal do cliente: <span className="font-semibold">{fmt(grupo.subtotal)}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}