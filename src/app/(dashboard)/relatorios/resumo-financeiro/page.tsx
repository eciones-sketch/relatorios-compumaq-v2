'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { DataTable } from '@/components/ui/DataTable';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { useReportExport } from '@/hooks/useReportExport';

interface ResumoData {
  database: string;
  assumptions: string[];
  summary: {
    period: { startDate: string; endDate: string };
    contasReceber: { totalContas: number; totalRecebido: number; totalEmAberto: number };
    contasPagar: { totalContas: number; totalPago: number; totalEmAberto: number };
    caixa: { entradas: number; saidas: number; saldo: number };
    banco: {
      entradas: number; saidas: number; saldo: number;
      grupos: Array<{ conta: string; creditos: number; debitos: number; saldo: number }>;
    };
    resumoGeral: {
      entradas: number; saidas: number; saldo: number;
      recebimentosPendentes: number; pagamentosPendentes: number;
    };
  };
}

function formatCurrency(value: number): string {
  return value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function getToday(): string {
  return new Date().toISOString().split('T')[0];
}

function getFirstDayOfMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export default function ResumoFinanceiroPage() {
  const [startDate, setStartDate] = useState(getFirstDayOfMonth());
  const [endDate, setEndDate] = useState(getToday());
  const [data, setData] = useState<ResumoData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function fetchResumo() {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/relatorios/resumo-financeiro?startDate=${startDate}&endDate=${endDate}`);
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Erro desconhecido' }));
        throw new Error(err.error || `Erro ${res.status}`);
      }
      const json = await res.json();
      setData(json);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao buscar dados');
    } finally {
      setLoading(false);
    }
  }

  const s = data?.summary;

  const bancoColumns = [
    { key: 'conta', label: 'Banco/Conta' },
    { key: 'creditos', label: 'Créditos', align: 'right' as const, render: (v: unknown) => formatCurrency(v as number) },
    { key: 'debitos', label: 'Débitos', align: 'right' as const, render: (v: unknown) => formatCurrency(v as number) },
    { key: 'saldo', label: 'Saldo', align: 'right' as const, render: (v: unknown) => {
      const val = v as number;
      return <span className={val >= 0 ? 'text-emerald-400' : 'text-red-400'}>{formatCurrency(val)}</span>;
    }},
  ];

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => {
    if (!s) return [];
    return [
      { categoria: 'Contas a Receber', total: s.contasReceber.totalRecebido, aberto: s.contasReceber.totalEmAberto, quantidade: s.contasReceber.totalContas },
      { categoria: 'Contas a Pagar', total: s.contasPagar.totalPago, aberto: s.contasPagar.totalEmAberto, quantidade: s.contasPagar.totalContas },
      { categoria: 'Caixa', total: s.caixa.entradas, aberto: s.caixa.saidas, quantidade: s.caixa.saldo },
      { categoria: 'Banco', total: s.banco.entradas, aberto: s.banco.saidas, quantidade: s.banco.saldo },
      { categoria: 'Resumo Geral', total: s.resumoGeral.entradas, aberto: s.resumoGeral.saidas, quantidade: s.resumoGeral.saldo },
    ];
  }, [s]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Resumo Financeiro',
    period: periodLabel,
    fileName: 'resumo-financeiro',
    columns: [
      { key: 'categoria', label: 'Categoria' },
      { key: 'total', label: 'Total/Entradas', align: 'right', format: (v) => formatCurrency(Number(v || 0)) },
      { key: 'aberto', label: 'Aberto/Saídas', align: 'right', format: (v) => formatCurrency(Number(v || 0)) },
      { key: 'quantidade', label: 'Qtd./Saldo', align: 'right', format: (v) => String(v ?? '') },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Resumo Financeiro</h1>

      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <DateInput label="Data Inicial" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Data Final" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="flex items-end gap-3">
          <Button onClick={fetchResumo} loading={loading}>Consultar</Button>
          <Button onClick={exportPDF} loading={exportingPdf} disabled={!s || loading} variant="outline">Exportar PDF</Button>
          <Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={!s || loading} variant="secondary">WhatsApp</Button>
        </div>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-900/30 border border-red-800 rounded-lg text-red-400">{error}</div>
      )}

      {loading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner size="lg" />
        </div>
      )}

      {s && !loading && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            <Card variant="success">
              <p className="text-sm text-gray-400">Contas a Receber</p>
              <p className="text-xl font-semibold text-white mt-1">{formatCurrency(s.contasReceber.totalRecebido)}</p>
              <p className="text-xs text-gray-500 mt-1">{s.contasReceber.totalContas} títulos · Em aberto: {formatCurrency(s.contasReceber.totalEmAberto)}</p>
            </Card>
            <Card variant="danger">
              <p className="text-sm text-gray-400">Contas a Pagar</p>
              <p className="text-xl font-semibold text-white mt-1">{formatCurrency(s.contasPagar.totalPago)}</p>
              <p className="text-xs text-gray-500 mt-1">{s.contasPagar.totalContas} títulos · Em aberto: {formatCurrency(s.contasPagar.totalEmAberto)}</p>
            </Card>
            <Card variant="info">
              <p className="text-sm text-gray-400">Caixa</p>
              <p className={`text-xl font-semibold mt-1 ${s.caixa.saldo >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatCurrency(s.caixa.saldo)}
              </p>
              <p className="text-xs text-gray-500 mt-1">Entradas: {formatCurrency(s.caixa.entradas)} · Saídas: {formatCurrency(s.caixa.saidas)}</p>
            </Card>
            <Card variant="info">
              <p className="text-sm text-gray-400">Banco</p>
              <p className={`text-xl font-semibold mt-1 ${s.banco.saldo >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatCurrency(s.banco.saldo)}
              </p>
              <p className="text-xs text-gray-500 mt-1">Entradas: {formatCurrency(s.banco.entradas)} · Saídas: {formatCurrency(s.banco.saidas)}</p>
            </Card>
            <Card variant={s.resumoGeral.saldo >= 0 ? 'success' : 'danger'}>
              <p className="text-sm text-gray-400">Resumo Geral</p>
              <p className={`text-xl font-semibold mt-1 ${s.resumoGeral.saldo >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                {formatCurrency(s.resumoGeral.saldo)}
              </p>
              <p className="text-xs text-gray-500 mt-1">
                Pendente receber: {formatCurrency(s.resumoGeral.recebimentosPendentes)} · Pendente pagar: {formatCurrency(s.resumoGeral.pagamentosPendentes)}
              </p>
            </Card>
          </div>

          {s.banco.grupos.length > 0 && (
            <Card title="Movimentos Bancários">
              <DataTable
                columns={bancoColumns}
                data={s.banco.grupos as unknown as Record<string, unknown>[]}
              />
            </Card>
          )}

          {data.assumptions && data.assumptions.length > 0 && (
            <Card title="Premissas do Mapeamento">
              <ul className="space-y-1">
                {data.assumptions.map((a, i) => (
                  <li key={i} className="text-sm text-gray-400">• {a}</li>
                ))}
              </ul>
            </Card>
          )}

          <p className="text-xs text-gray-600">
            Banco: {data.database} · Período: {s.period.startDate} a {s.period.endDate}
          </p>
        </div>
      )}
    </div>
  );
}