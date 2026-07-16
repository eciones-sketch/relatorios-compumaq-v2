'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { useReportExport } from '@/hooks/useReportExport';

function fmt(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function today() { return new Date().toISOString().split('T')[0]; }
function firstDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }

interface RankingItem {
  produtoCodigo: number;
  descricao: string;
  tipo: string;
  quantidadeTotal: number;
  custoUnitario: number;
  precoUnitario: number;
  custoTotal: number;
  vendaTotal: number;
}

function RankingTable({ title, items }: { title: string; items: RankingItem[] }) {
  return (
    <Card title={title}>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
              <th className="px-3 py-2 text-left">Ranking</th>
              <th className="px-3 py-2 text-left">Produto</th>
              <th className="px-3 py-2 text-left">Descrição</th>
              <th className="px-3 py-2 text-right">Qtd.</th>
              <th className="px-3 py-2 text-right">Custo Unit.</th>
              <th className="px-3 py-2 text-right">Preço Unit.</th>
              <th className="px-3 py-2 text-right">Custo Total</th>
              <th className="px-3 py-2 text-right">Venda Total</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item, index) => (
              <tr key={`${title}-${item.produtoCodigo}-${index}`} className="border-b border-gray-800 text-gray-300">
                <td className="px-3 py-2">{index + 1}</td>
                <td className="px-3 py-2">{item.produtoCodigo ?? '-'}</td>
                <td className="px-3 py-2">{item.descricao}</td>
                <td className="px-3 py-2 text-right">{item.quantidadeTotal}</td>
                <td className="px-3 py-2 text-right">{fmt(item.custoUnitario)}</td>
                <td className="px-3 py-2 text-right">{fmt(item.precoUnitario)}</td>
                <td className="px-3 py-2 text-right">{fmt(item.custoTotal)}</td>
                <td className="px-3 py-2 text-right">{fmt(item.vendaTotal)}</td>
              </tr>
            ))}
            {items.length === 0 && (
              <tr className="text-gray-500">
                <td colSpan={8} className="px-3 py-3 text-center">Nenhum item encontrado no período.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default function OSRankingPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [servicos, setServicos] = useState<RankingItem[]>([]);
  const [produtos, setProdutos] = useState<RankingItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({
    totalCustoServicos: 0,
    totalVendaServicos: 0,
    totalCustoPecas: 0,
    totalVendaPecas: 0,
    totalGeral: 0,
  });

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate });
      const res = await fetch(`/api/relatorios/os-ranking?${params.toString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setServicos(json.servicos || []);
      setProdutos(json.produtos || []);
      setTotals(json.totals || {
        totalCustoServicos: 0,
        totalVendaServicos: 0,
        totalCustoPecas: 0,
        totalVendaPecas: 0,
        totalGeral: 0,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => ([
    ...servicos.map((item) => ({ categoria: 'Serviço', ...item })),
    ...produtos.map((item) => ({ categoria: 'Produto', ...item })),
  ]), [produtos, servicos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Ranking Produtos/Serviços OS',
    period: periodLabel,
    fileName: 'os-ranking',
    columns: [
      { key: 'categoria', label: 'Categoria' },
      { key: 'produtoCodigo', label: 'Produto' },
      { key: 'descricao', label: 'Descrição' },
      { key: 'tipo', label: 'Tipo' },
      { key: 'quantidadeTotal', label: 'Qtd.', align: 'right', format: (v) => String(v ?? '') },
      { key: 'custoUnitario', label: 'Custo Unit.', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'precoUnitario', label: 'Preço Unit.', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'custoTotal', label: 'Custo Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'vendaTotal', label: 'Venda Total', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Ranking Produtos/Serviços OS</h1>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <DateInput label="Início" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Fim" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {(servicos.length > 0 || produtos.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 mb-6">
          <Card variant="info"><p className="text-sm text-gray-400">Custo Serviços</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalCustoServicos)}</p></Card>
          <Card variant="success"><p className="text-sm text-gray-400">Venda Serviços</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalVendaServicos)}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Custo Peças</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalCustoPecas)}</p></Card>
          <Card variant="success"><p className="text-sm text-gray-400">Venda Peças</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalVendaPecas)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalGeral)}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && servicos.length === 0 && produtos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar o ranking de OS fechadas.</p></Card>
        )}
        <RankingTable title="Ranking de Serviços" items={servicos} />
        <RankingTable title="Ranking de Produtos" items={produtos} />
      </div>
    </div>
  );
}