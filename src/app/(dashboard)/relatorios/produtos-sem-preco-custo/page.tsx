'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { useReportExport } from '@/hooks/useReportExport';

interface ProdutoSemPrecoCusto extends Record<string, unknown> {
  CODIGO: number | string;
  DESCRICAO: string;
  PRECOVENDA: number | null;
  PRECOMPRA: number | null;
}

function fmtCurrency(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  return amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function ProdutosSemPrecoCustoPage() {
  const [data, setData] = useState<ProdutoSemPrecoCusto[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/relatorios/produtos-sem-preco-custo');
      if (!response.ok) {
        throw new Error((await response.json().catch(() => ({}))).error || `Erro ${response.status}`);
      }
      const json = await response.json();
      setData(json.rows || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar relatório');
    } finally {
      setLoading(false);
    }
  }

  const period = useMemo(() => `Total de registros: ${data.length}`, [data.length]);

  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Produtos Sem Preço de Custo',
    period,
    fileName: 'produtos-sem-preco-custo',
    columns: [
      { key: 'CODIGO', label: 'Código' },
      { key: 'DESCRICAO', label: 'Descrição' },
      { key: 'PRECOVENDA', label: 'Preço Venda' },
      { key: 'PRECOMPRA', label: 'Preço Custo' },
    ],
    data,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-2">Produtos Sem Preço de Custo</h1>
      <p className="text-sm text-gray-400 mb-6">Lista produtos com preço de custo nulo ou zerado.</p>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <div className="flex items-end gap-3">
          <Button onClick={fetchData} loading={loading}>Consultar</Button>
          <Button onClick={exportPDF} loading={exportingPdf} disabled={data.length === 0 || loading} variant="outline">Exportar PDF</Button>
          <Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={data.length === 0 || loading} variant="secondary">Enviar WhatsApp</Button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">{error}</div>}

      <div className="grid gap-4 sm:grid-cols-1 mb-6">
        <Card variant="warning"><p className="text-sm text-gray-400">Produtos encontrados</p><p className="mt-1 text-xl font-semibold text-white">{data.length}</p></Card>
      </div>

      <Card title="Produtos">
        <DataTable
          columns={[
            { key: 'CODIGO', label: 'Código' },
            { key: 'DESCRICAO', label: 'Descrição' },
            { key: 'PRECOVENDA', label: 'Preço Venda', align: 'right', render: value => fmtCurrency(value) },
            { key: 'PRECOMPRA', label: 'Preço Custo', align: 'right', render: value => fmtCurrency(value) },
          ]}
          data={data as unknown as Record<string, unknown>[]}
          loading={loading}
          emptyMessage="Clique em Consultar para listar produtos sem preço de custo."
        />
      </Card>
    </div>
  );
}