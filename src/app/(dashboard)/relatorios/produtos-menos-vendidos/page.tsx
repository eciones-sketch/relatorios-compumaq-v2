'use client';

import { useMemo, useRef, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';

function fmtCurrency(value: number) {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtNumber(value: number) {
  return value.toLocaleString('pt-BR');
}

function today() {
  return new Date().toISOString().split('T')[0];
}

function firstDay() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

interface ProdutoRankingItem {
  codigo: number;
  descricao: string;
  quantidadeVendida: number;
  custoUnitario: number;
  precoVenda: number;
  totalVendido: number;
}

interface ProdutoRankingResponse {
  items: ProdutoRankingItem[];
  totals: {
    quantidadeTotal: number;
    valorTotal: number;
    produtos: number;
  };
}

function buildPrintHtml(title: string, startDate: string, endDate: string, items: ProdutoRankingItem[]) {
  const rows = items.map((item, index) => `
    <tr>
      <td>${index + 1}</td>
      <td>${item.codigo ?? '-'}</td>
      <td>${item.descricao}</td>
      <td style="text-align:right;">${fmtNumber(item.quantidadeVendida)}</td>
      <td style="text-align:right;">${fmtCurrency(item.custoUnitario)}</td>
      <td style="text-align:right;">${fmtCurrency(item.precoVenda)}</td>
      <td style="text-align:right;">${fmtCurrency(item.totalVendido)}</td>
    </tr>
  `).join('');

  return `
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>${title}</title>
        <style>
          body { font-family: Arial, sans-serif; padding: 24px; color: #111827; }
          h1 { margin: 0 0 8px; font-size: 24px; }
          p { margin: 0 0 16px; color: #4b5563; }
          table { width: 100%; border-collapse: collapse; font-size: 12px; }
          th, td { border: 1px solid #d1d5db; padding: 8px; }
          th { background: #f3f4f6; text-align: left; }
        </style>
      </head>
      <body>
        <h1>${title}</h1>
        <p>Período: ${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}</p>
        <table>
          <thead>
            <tr>
              <th>Ranking</th>
              <th>Código</th>
              <th>Descrição</th>
              <th>Qtd. Vendida</th>
              <th>Custo Unitário</th>
              <th>Preço Venda</th>
              <th>Total Vendido</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </body>
    </html>
  `;
}

export default function ProdutosMenosVendidosPage() {
  const [dataInicio, setDataInicio] = useState(firstDay());
  const [dataFim, setDataFim] = useState(today());
  const [items, setItems] = useState<ProdutoRankingItem[]>([]);
  const [totals, setTotals] = useState<ProdutoRankingResponse['totals']>({ quantidadeTotal: 0, valorTotal: 0, produtos: 0 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const printFrameRef = useRef<HTMLIFrameElement | null>(null);

  const periodLabel = useMemo(() => {
    const start = new Date(`${dataInicio}T00:00:00`).toLocaleDateString('pt-BR');
    const end = new Date(`${dataFim}T00:00:00`).toLocaleDateString('pt-BR');
    return `${start} até ${end}`;
  }, [dataFim, dataInicio]);

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ dataInicio, dataFim });
      const response = await fetch(`/api/relatorios/produtos-menos-vendidos?${params.toString()}`);
      if (!response.ok) {
        throw new Error((await response.json().catch(() => ({}))).error || `Erro ${response.status}`);
      }
      const json: ProdutoRankingResponse = await response.json();
      setItems(json.items || []);
      setTotals(json.totals || { quantidadeTotal: 0, valorTotal: 0, produtos: 0 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar relatório');
    } finally {
      setLoading(false);
    }
  }

  function handlePrint() {
    if (items.length === 0) return;
    const iframe = printFrameRef.current;
    if (!iframe?.contentWindow?.document) return;
    iframe.contentWindow.document.open();
    iframe.contentWindow.document.write(buildPrintHtml('Produtos Menos Vendidos', dataInicio, dataFim, items));
    iframe.contentWindow.document.close();
    iframe.contentWindow.focus();
    iframe.contentWindow.print();
  }

  function handleExportPdf() {
    handlePrint();
  }

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-2">Produtos Menos Vendidos</h1>
      <p className="text-sm text-gray-400 mb-6">Ranking de produtos com menor volume vendido por período.</p>

      <div className="flex flex-col lg:flex-row lg:items-end gap-3 mb-6">
        <DateInput label="Data inicial" value={dataInicio} onChange={event => setDataInicio(event.target.value)} />
        <DateInput label="Data final" value={dataFim} onChange={event => setDataFim(event.target.value)} />
        <div className="flex gap-3">
          <Button onClick={fetchData} loading={loading}>Consultar</Button>
          <Button onClick={handlePrint} disabled={items.length === 0}>Imprimir</Button>
          <Button onClick={handleExportPdf} disabled={items.length === 0}>Exportar PDF</Button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">{error}</div>}

      {items.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <Card variant="info"><p className="text-sm text-gray-400">Período</p><p className="mt-1 text-sm font-semibold text-white">{periodLabel}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Qtd. Total Vendida</p><p className="mt-1 text-xl font-semibold text-white">{fmtNumber(totals.quantidadeTotal)}</p></Card>
          <Card variant="success"><p className="text-sm text-gray-400">Total Vendido</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.valorTotal)}</p></Card>
        </div>
      )}

      <Card title="Ranking de Produtos">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                <th className="px-3 py-2 text-left">#</th>
                <th className="px-3 py-2 text-left">Código</th>
                <th className="px-3 py-2 text-left">Descrição</th>
                <th className="px-3 py-2 text-right">Qtd. Vendida</th>
                <th className="px-3 py-2 text-right">Custo Unitário</th>
                <th className="px-3 py-2 text-right">Preço Venda</th>
                <th className="px-3 py-2 text-right">Total Vendido</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => (
                <tr key={`${item.codigo}-${index}`} className="border-b border-gray-800 text-gray-300">
                  <td className="px-3 py-2 font-medium text-white">{index + 1}</td>
                  <td className="px-3 py-2">{item.codigo ?? '-'}</td>
                  <td className="px-3 py-2">{item.descricao}</td>
                  <td className="px-3 py-2 text-right">{fmtNumber(item.quantidadeVendida)}</td>
                  <td className="px-3 py-2 text-right">{fmtCurrency(item.custoUnitario)}</td>
                  <td className="px-3 py-2 text-right">{fmtCurrency(item.precoVenda)}</td>
                  <td className="px-3 py-2 text-right">{fmtCurrency(item.totalVendido)}</td>
                </tr>
              ))}
              {!loading && items.length === 0 && (
                <tr className="text-gray-500">
                  <td colSpan={7} className="px-3 py-4 text-center">Clique em Consultar para carregar o ranking.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      <iframe ref={printFrameRef} className="hidden" title="print-produtos-menos-vendidos" />
    </div>
  );
}