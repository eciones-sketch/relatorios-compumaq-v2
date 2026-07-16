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

interface OsItem {
  produtoCodigo: number;
  descricao: string;
  quantidade: number;
  preco: number;
  custo: number;
  tipo: string;
}

interface OrdemServico {
  codigo: number;
  numeroOs: number;
  dataEntrada: string | null;
  dataSaida: string | null;
  status: string;
  statusLabel: string;
  veiculo: string;
  totalOs: number;
  itens: OsItem[];
}

interface GrupoCliente {
  clienteCodigo: string;
  clienteNome: string;
  subtotal: number;
  ordens: OrdemServico[];
}

export default function OSPeriodoPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [status, setStatus] = useState('todas');
  const [grupos, setGrupos] = useState<GrupoCliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ totalGeral: 0, clientes: 0, ordens: 0 });

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate, status });
      const res = await fetch(`/api/relatorios/os-periodo?${params.toString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setGrupos(json.grupos || []);
      setTotals(json.totals || { totalGeral: 0, clientes: 0, ordens: 0 });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => grupos.flatMap((grupo) => grupo.ordens.flatMap<Record<string, unknown>>((ordem) => {
    if (ordem.itens.length === 0) {
      return [{
        clienteNome: grupo.clienteNome,
        numeroOs: ordem.numeroOs,
        dataEntrada: ordem.dataEntrada,
        dataSaida: ordem.dataSaida,
        statusLabel: ordem.statusLabel,
        veiculo: ordem.veiculo,
        totalOs: ordem.totalOs,
        tipo: '',
        produtoCodigo: '',
        descricao: '',
        quantidade: '',
        preco: '',
        custo: '',
      }];
    }
    return ordem.itens.map((item) => ({
      clienteNome: grupo.clienteNome,
      numeroOs: ordem.numeroOs,
      dataEntrada: ordem.dataEntrada,
      dataSaida: ordem.dataSaida,
      statusLabel: ordem.statusLabel,
      veiculo: ordem.veiculo,
      totalOs: ordem.totalOs,
      tipo: item.tipo,
      produtoCodigo: item.produtoCodigo,
      descricao: item.descricao,
      quantidade: item.quantidade,
      preco: item.preco,
      custo: item.custo,
    }));
  })), [grupos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'OS por Período',
    period: periodLabel,
    fileName: 'os-periodo',
    columns: [
      { key: 'clienteNome', label: 'Cliente' },
      { key: 'numeroOs', label: 'OS' },
      { key: 'dataEntrada', label: 'Entrada', format: (v) => fmtDate(v as string | null) },
      { key: 'dataSaida', label: 'Saída', format: (v) => fmtDate(v as string | null) },
      { key: 'statusLabel', label: 'Status' },
      { key: 'veiculo', label: 'Veículo' },
      { key: 'totalOs', label: 'Total OS', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'tipo', label: 'Tipo' },
      { key: 'produtoCodigo', label: 'Produto' },
      { key: 'descricao', label: 'Descrição' },
      { key: 'quantidade', label: 'Qtd.', align: 'right', format: (v) => String(v ?? '') },
      { key: 'preco', label: 'Preço', align: 'right', format: (v) => v === '' ? '' : fmt(Number(v || 0)) },
      { key: 'custo', label: 'Custo', align: 'right', format: (v) => v === '' ? '' : fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">OS por Período</h1>
      <div className="grid gap-3 mb-6 sm:grid-cols-4">
        <DateInput label="Período inicial" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Período final" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <div className="w-full">
          <label className="block text-sm text-gray-400 mb-1">Status</label>
          <select value={status} onChange={e => setStatus(e.target.value)} className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors">
            <option value="todas">Todas</option>
            <option value="abertas">Abertas</option>
            <option value="fechadas">Fechadas</option>
          </select>
        </div>
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.ordens > 0 && (
        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <Card variant="success"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalGeral)}</p></Card>
          <Card variant="info"><p className="text-sm text-gray-400">Clientes</p><p className="text-xl font-semibold text-white mt-1">{totals.clientes}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Ordens</p><p className="text-xl font-semibold text-white mt-1">{totals.ordens}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && grupos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar ordens de serviço por período.</p></Card>
        )}
        {grupos.map((grupo) => (
          <Card key={`${grupo.clienteCodigo}-${grupo.clienteNome}`} title={`${grupo.clienteNome} (${grupo.clienteCodigo || 'sem código'})`}>
            <div className="space-y-6">
              {grupo.ordens.map((ordem) => (
                <div key={ordem.codigo} className="rounded-lg border border-gray-800 bg-gray-950/40 p-4">
                  <div className="grid gap-3 md:grid-cols-6 text-sm mb-4">
                    <div><p className="text-gray-500">OS</p><p className="text-white font-medium">{ordem.numeroOs}</p></div>
                    <div><p className="text-gray-500">Entrada</p><p className="text-white font-medium">{fmtDate(ordem.dataEntrada)}</p></div>
                    <div><p className="text-gray-500">Saída</p><p className="text-white font-medium">{fmtDate(ordem.dataSaida)}</p></div>
                    <div><p className="text-gray-500">Status</p><p className="text-white font-medium">{ordem.statusLabel}</p></div>
                    <div><p className="text-gray-500">Veículo</p><p className="text-white font-medium">{ordem.veiculo || '-'}</p></div>
                    <div><p className="text-gray-500">Total</p><p className="text-white font-medium">{fmt(ordem.totalOs)}</p></div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                          <th className="px-3 py-2 text-left">Tipo</th>
                          <th className="px-3 py-2 text-left">Produto</th>
                          <th className="px-3 py-2 text-left">Descrição</th>
                          <th className="px-3 py-2 text-right">Qtd.</th>
                          <th className="px-3 py-2 text-right">Preço</th>
                          <th className="px-3 py-2 text-right">Custo</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ordem.itens.map((item, index) => (
                          <tr key={`${ordem.codigo}-${index}`} className="border-b border-gray-800 text-gray-300">
                            <td className="px-3 py-2">{item.tipo || '-'}</td>
                            <td className="px-3 py-2">{item.produtoCodigo ?? '-'}</td>
                            <td className="px-3 py-2">{item.descricao}</td>
                            <td className="px-3 py-2 text-right">{item.quantidade}</td>
                            <td className="px-3 py-2 text-right">{fmt(item.preco)}</td>
                            <td className="px-3 py-2 text-right">{fmt(item.custo)}</td>
                          </tr>
                        ))}
                        {ordem.itens.length === 0 && (
                          <tr className="text-gray-500">
                            <td colSpan={6} className="px-3 py-3 text-center">OS sem itens vinculados.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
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