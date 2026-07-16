'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { DataTable } from '@/components/ui/DataTable';
import { useReportExport } from '@/hooks/useReportExport';

interface ProdutoMovimentacaoItem extends Record<string, unknown> {
  codigo: number | string;
  descricao: string;
  entrada: number;
  saida: number;
  saldo: number;
  saldoAtual: number;
  precoCompra: number;
  precoVenda: number;
  totalCompra: number;
  totalVenda: number;
}

interface ProdutoMovimentacaoResponse {
  items: ProdutoMovimentacaoItem[];
  totals: {
    entradaTotal: number;
    saidaTotal: number;
    saldoTotal: number;
    saldoAtualTotal: number;
    totalGeralCompra: number;
    totalGeralVenda: number;
    produtos: number;
  };
}

interface SessionResponse {
  authenticated: boolean;
  user?: {
    nome?: string;
    cnpj?: string;
  };
}

function fmtCurrency(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  return amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtNumber(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  return amount.toLocaleString('pt-BR');
}

function today() {
  return new Date().toISOString().split('T')[0];
}

function firstDay() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

export default function ProdutosMovimentacaoPage() {
  const [dataInicio, setDataInicio] = useState(firstDay());
  const [dataFim, setDataFim] = useState(today());
  const [data, setData] = useState<ProdutoMovimentacaoItem[]>([]);
  const [companyName, setCompanyName] = useState('Compumaq');
  const [companyCnpj, setCompanyCnpj] = useState('');
  const [totals, setTotals] = useState<ProdutoMovimentacaoResponse['totals']>({
    entradaTotal: 0,
    saidaTotal: 0,
    saldoTotal: 0,
    saldoAtualTotal: 0,
    totalGeralCompra: 0,
    totalGeralVenda: 0,
    produtos: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const periodLabel = useMemo(() => {
    const start = new Date(`${dataInicio}T00:00:00`).toLocaleDateString('pt-BR');
    const end = new Date(`${dataFim}T00:00:00`).toLocaleDateString('pt-BR');
    return `${start} até ${end}`;
  }, [dataFim, dataInicio]);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(async (response) => {
        if (!response.ok) {
          return null;
        }

        return response.json() as Promise<SessionResponse>;
      })
      .then((session) => {
        if (!session?.authenticated) {
          return;
        }

        setCompanyName(session.user?.nome?.trim() || 'Compumaq');
        setCompanyCnpj(session.user?.cnpj?.trim() || '');
      })
      .catch(() => undefined);
  }, []);

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ dataInicio, dataFim });
      const response = await fetch(`/api/relatorios/produtos-movimentacao?${params.toString()}`);
      if (!response.ok) {
        throw new Error((await response.json().catch(() => ({}))).error || `Erro ${response.status}`);
      }
      const json: ProdutoMovimentacaoResponse = await response.json();
      setData(json.items || []);
      setTotals(json.totals || {
        entradaTotal: 0,
        saidaTotal: 0,
        saldoTotal: 0,
        saldoAtualTotal: 0,
        totalGeralCompra: 0,
        totalGeralVenda: 0,
        produtos: 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar relatório');
    } finally {
      setLoading(false);
    }
  }

  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    companyName,
    title: 'Movimentação de Produtos',
    period: periodLabel,
    fileName: 'movimentacao-produtos',
    whatsappMessage: `Segue o relatório de movimentação de produtos (${periodLabel}).`,
    columns: [
      { key: 'codigo', label: 'Código' },
      { key: 'descricao', label: 'Descrição' },
      { key: 'entrada', label: 'Entrada', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'saida', label: 'Saída', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'saldo', label: 'Saldo', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'saldoAtual', label: 'Saldo Atual', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'precoCompra', label: 'Preço Compra', align: 'right', format: (value) => fmtCurrency(value) },
      { key: 'precoVenda', label: 'Preço Venda', align: 'right', format: (value) => fmtCurrency(value) },
      { key: 'totalCompra', label: 'Total Compra', align: 'right', format: (value) => fmtCurrency(value) },
      { key: 'totalVenda', label: 'Total Venda', align: 'right', format: (value) => fmtCurrency(value) },
    ],
    data,
  });

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold text-white">Movimentação de Produtos</h1>
      <p className="text-sm font-medium text-gray-300">
        Empresa: {companyName}{companyCnpj ? ` • CNPJ: ${companyCnpj}` : ''}
      </p>
      <p className="mb-6 text-sm text-gray-400">
        Entradas por compra, saídas por venda, saldo do período e saldo atual por produto.
      </p>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end">
        <DateInput label="Data inicial" value={dataInicio} onChange={(event) => setDataInicio(event.target.value)} />
        <DateInput label="Data final" value={dataFim} onChange={(event) => setDataFim(event.target.value)} />
        <div className="flex items-end gap-3">
          <Button onClick={fetchData} loading={loading}>Consultar</Button>
          <Button onClick={exportPDF} loading={exportingPdf} disabled={data.length === 0 || loading} variant="outline">Exportar PDF</Button>
          <Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={data.length === 0 || loading} variant="secondary">Enviar WhatsApp</Button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">{error}</div>}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card variant="info"><p className="text-sm text-gray-400">Produtos</p><p className="mt-1 text-xl font-semibold text-white">{fmtNumber(totals.produtos)}</p></Card>
        <Card variant="success"><p className="text-sm text-gray-400">Total Geral Compra</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.totalGeralCompra)}</p></Card>
        <Card variant="warning"><p className="text-sm text-gray-400">Total Geral Venda</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.totalGeralVenda)}</p></Card>
        <Card variant="default"><p className="text-sm text-gray-400">Saldo Atual Total</p><p className="mt-1 text-xl font-semibold text-white">{fmtNumber(totals.saldoAtualTotal)}</p></Card>
      </div>

      <Card title="Produtos por período">
        <DataTable
          columns={[
            { key: 'codigo', label: 'Código' },
            { key: 'descricao', label: 'Descrição' },
            { key: 'entrada', label: 'Entrada', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'saida', label: 'Saída', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'saldo', label: 'Saldo', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'saldoAtual', label: 'Saldo Atual', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'precoCompra', label: 'Preço Compra', align: 'right', render: (value) => fmtCurrency(value) },
            { key: 'precoVenda', label: 'Preço Venda', align: 'right', render: (value) => fmtCurrency(value) },
            { key: 'totalCompra', label: 'Total Compra', align: 'right', render: (value) => fmtCurrency(value) },
            { key: 'totalVenda', label: 'Total Venda', align: 'right', render: (value) => fmtCurrency(value) },
          ]}
          data={data as unknown as Record<string, unknown>[]}
          loading={loading}
          emptyMessage="Clique em Consultar para listar a movimentação de produtos."
        />
      </Card>
    </div>
  );
}