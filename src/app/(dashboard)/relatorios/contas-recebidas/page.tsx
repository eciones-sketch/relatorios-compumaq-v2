'use client';

import { useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Input } from '@/components/ui/Input';
import { useReportExport } from '@/hooks/useReportExport';

function fmt(v: number) { return v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
function today() { return new Date().toISOString().split('T')[0]; }
function firstDay() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-01`; }
function fmtDate(v: string | null) { return v ? new Date(v).toLocaleDateString('pt-BR') : '-'; }

interface ContaRecebida {
  documento: string;
  parcela: string;
  emissao: string | null;
  vencimento: string | null;
  valorOriginal: number;
  valorPago: number;
  dataPagto: string | null;
  dataBaixa: string | null;
  saldo: number;
}

interface GrupoCliente {
  clienteCodigo: string;
  clienteNome: string;
  subtotalValorOriginal: number;
  subtotalValorPago: number;
  subtotalSaldo: number;
  contas: ContaRecebida[];
}

export default function ContasRecebidasPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [cliente, setCliente] = useState('');
  const [dateField, setDateField] = useState('DATAPAGTO');
  const [grupos, setGrupos] = useState<GrupoCliente[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [totals, setTotals] = useState({ totalGeral: 0, totalPago: 0, totalSaldo: 0, clientes: 0, contas: 0 });

  async function fetchData() {
    setLoading(true); setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate, dateField });
      if (cliente.trim()) params.set('cliente', cliente.trim());
      const res = await fetch(`/api/relatorios/contas-recebidas?${params.toString()}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setGrupos(json.grupos || []);
      setTotals(json.totals || { totalGeral: 0, totalPago: 0, totalSaldo: 0, clientes: 0, contas: 0 });
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); }
    finally { setLoading(false); }
  }

  const periodLabel = useMemo(() => `${new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR')} até ${new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR')}`, [endDate, startDate]);
  const exportRows = useMemo(() => grupos.flatMap((grupo) => grupo.contas.map((conta) => ({
    clienteNome: grupo.clienteNome,
    documento: conta.documento,
    parcela: conta.parcela,
    emissao: conta.emissao,
    vencimento: conta.vencimento,
    valorOriginal: conta.valorOriginal,
    valorPago: conta.valorPago,
    dataPagto: conta.dataPagto || conta.dataBaixa,
    saldo: conta.saldo,
  }))), [grupos]);
  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Contas Recebidas',
    period: periodLabel,
    fileName: 'contas-recebidas',
    columns: [
      { key: 'clienteNome', label: 'Cliente' },
      { key: 'documento', label: 'Documento' },
      { key: 'parcela', label: 'Parcela' },
      { key: 'emissao', label: 'Emissão', format: (v) => fmtDate(v as string | null) },
      { key: 'vencimento', label: 'Vencimento', format: (v) => fmtDate(v as string | null) },
      { key: 'valorOriginal', label: 'Valor Original', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'valorPago', label: 'Valor Pago', align: 'right', format: (v) => fmt(Number(v || 0)) },
      { key: 'dataPagto', label: 'Data Pagto', format: (v) => fmtDate(v as string | null) },
      { key: 'saldo', label: 'Saldo', align: 'right', format: (v) => fmt(Number(v || 0)) },
    ],
    data: exportRows,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Contas Recebidas</h1>
      <div className="grid gap-3 mb-6 sm:grid-cols-5">
        <DateInput label="Período inicial" value={startDate} onChange={e => setStartDate(e.target.value)} />
        <DateInput label="Período final" value={endDate} onChange={e => setEndDate(e.target.value)} />
        <Input label="Código do cliente" value={cliente} onChange={e => setCliente(e.target.value)} placeholder="Opcional" />
        <div className="w-full">
          <label className="block text-sm text-gray-400 mb-1">Filtrar por</label>
          <select value={dateField} onChange={e => setDateField(e.target.value)} className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors">
            <option value="DATAPAGTO">Data Pagto</option>
            <option value="DATABAIXA">Data Baixa</option>
          </select>
        </div>
        <div className="flex items-end gap-3"><Button onClick={fetchData} loading={loading}>Consultar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={exportRows.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={exportRows.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      {totals.contas > 0 && (
        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <Card variant="info"><p className="text-sm text-gray-400">Total Geral</p><p className="text-xl font-semibold text-white mt-1">{fmt(totals.totalGeral)}</p></Card>
          <Card variant="success"><p className="text-sm text-gray-400">Valor Pago</p><p className="text-xl font-semibold text-emerald-400 mt-1">{fmt(totals.totalPago)}</p></Card>
          <Card variant="warning"><p className="text-sm text-gray-400">Saldo</p><p className="text-xl font-semibold text-amber-400 mt-1">{fmt(totals.totalSaldo)}</p></Card>
        </div>
      )}
      <div className="space-y-6">
        {!loading && grupos.length === 0 && (
          <Card><p className="text-gray-400 text-sm">Clique em Consultar para buscar contas recebidas.</p></Card>
        )}
        {grupos.map((grupo) => (
          <Card key={`${grupo.clienteCodigo}-${grupo.clienteNome}`} title={grupo.clienteNome}>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-800 text-gray-400 uppercase text-xs">
                    <th className="px-3 py-2 text-left">Documento</th>
                    <th className="px-3 py-2 text-left">Emissão</th>
                    <th className="px-3 py-2 text-left">Vencimento</th>
                    <th className="px-3 py-2 text-right">Valor Original</th>
                    <th className="px-3 py-2 text-right">Valor Pago</th>
                    <th className="px-3 py-2 text-left">Data Pagto</th>
                    <th className="px-3 py-2 text-right">Saldo</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.contas.map((conta, index) => (
                    <tr key={`${grupo.clienteCodigo}-${conta.documento}-${index}`} className="border-b border-gray-800 text-gray-300">
                      <td className="px-3 py-2">{conta.documento}{conta.parcela ? `/${conta.parcela}` : ''}</td>
                      <td className="px-3 py-2">{fmtDate(conta.emissao)}</td>
                      <td className="px-3 py-2">{fmtDate(conta.vencimento)}</td>
                      <td className="px-3 py-2 text-right">{fmt(conta.valorOriginal)}</td>
                      <td className="px-3 py-2 text-right">{fmt(conta.valorPago)}</td>
                      <td className="px-3 py-2">{fmtDate(conta.dataPagto || conta.dataBaixa)}</td>
                      <td className="px-3 py-2 text-right">{fmt(conta.saldo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex justify-end">
              <div className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white">
                Subtotal: <span className="font-semibold">{fmt(grupo.subtotalValorOriginal)}</span> | Pago: <span className="font-semibold text-emerald-400">{fmt(grupo.subtotalValorPago)}</span> | Saldo: <span className="font-semibold text-amber-400">{fmt(grupo.subtotalSaldo)}</span>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}