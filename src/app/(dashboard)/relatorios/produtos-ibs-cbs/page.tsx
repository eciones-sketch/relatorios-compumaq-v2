'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { useReportExport } from '@/hooks/useReportExport';

interface ProdutoIbsCbs extends Record<string, unknown> {
  CODIGO: number | string;
  CODBARRA: string | null;
  DESCRICAO: string;
  NCM: string | null;
  CEST: string | null;
  TIPOICMS: string | null;
  ENT_CST: string | null;
  IBSCBS_CST: string | null;
  IBSCBS_CCLASSTRIB: string | null;
  IBS_PIBSUF: string | null;
  IBS_PREDALIQ: number | null;
  CBS_PCBS: string | null;
  IBS_PALIQEFET: number | null;
  CBS_PALIQEFET: number | null;
  CBS_PREDALIQ: number | null;
}

interface SessionResponse {
  authenticated: boolean;
  user?: {
    nome?: string;
    cnpj?: string;
  };
}

function fmtNumber(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  return amount.toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
}

export default function ProdutosIbsCbsPage() {
  const [data, setData] = useState<ProdutoIbsCbs[]>([]);
  const [companyName, setCompanyName] = useState('Compumaq');
  const [companyCnpj, setCompanyCnpj] = useState('');
  const [ncm, setNcm] = useState('');
  const [cest, setCest] = useState('');
  const [semValor, setSemValor] = useState<'todos' | 'ibs' | 'cbs' | ''>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json() as Promise<SessionResponse>;
      })
      .then((session) => {
        if (!session?.authenticated) return;
        setCompanyName(session.user?.nome?.trim() || 'Compumaq');
        setCompanyCnpj(session.user?.cnpj?.trim() || '');
      })
      .catch(() => undefined);
  }, []);

  const periodLabel = useMemo(() => {
    const parts: string[] = [];
    if (ncm) parts.push(`NCM: ${ncm}`);
    if (cest) parts.push(`CEST: ${cest}`);
    if (semValor) {
      const label = semValor === 'ibs' ? 'sem IBS' : semValor === 'cbs' ? 'sem CBS' : 'sem IBS/CBS';
      parts.push(label);
    }
    return parts.length > 0 ? parts.join(' • ') : 'Todos os produtos';
  }, [ncm, cest, semValor]);

  async function fetchData() {
    setLoading(true);
    setError('');
    setCurrentPage(1);
    try {
      const params = new URLSearchParams();
      if (ncm) params.set('ncm', ncm);
      if (cest) params.set('cest', cest);
      if (semValor) params.set('semValor', semValor);
      params.set('limit', '500');

      const response = await fetch(`/api/relatorios/produtos-ibs-cbs?${params.toString()}`);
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

  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return data.slice(start, start + pageSize);
  }, [data, currentPage, pageSize]);

  const totalPages = useMemo(() => Math.max(1, Math.ceil(data.length / pageSize)), [data.length, pageSize]);

  const { exportPDF, shareWhatsApp, exportExcel, exportingPdf, sharingWhatsApp, exportingExcel } = useReportExport({
    companyName,
    title: 'Produtos IBS/CBS',
    period: periodLabel,
    fileName: 'produtos-ibs-cbs',
    whatsappMessage: `Segue o relatório de produtos IBS/CBS (${periodLabel}).`,
    columns: [
      { key: 'CODIGO', label: 'Código' },
      { key: 'CODBARRA', label: 'Código de Barras' },
      { key: 'DESCRICAO', label: 'Descrição' },
      { key: 'NCM', label: 'NCM' },
      { key: 'CEST', label: 'CEST' },
      { key: 'TIPOICMS', label: 'Tipo ICMS' },
      { key: 'ENT_CST', label: 'ENT CST' },
      { key: 'IBSCBS_CST', label: 'IBS/CBS CST' },
      { key: 'IBSCBS_CCLASSTRIB', label: 'IBS/CBS C. Class. Trib.' },
      { key: 'IBS_PIBSUF', label: 'IBS PIBSUF' },
      { key: 'IBS_PREDALIQ', label: 'IBS % Red. Alíq.', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'CBS_PCBS', label: 'CBS PCBS' },
      { key: 'IBS_PALIQEFET', label: 'IBS % Alíq. Efet.', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'CBS_PALIQEFET', label: 'CBS % Alíq. Efet.', align: 'right', format: (value) => fmtNumber(value) },
      { key: 'CBS_PREDALIQ', label: 'CBS % Red. Alíq.', align: 'right', format: (value) => fmtNumber(value) },
    ],
    data,
  });

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold text-white">Produtos IBS/CBS</h1>
      <p className="text-sm font-medium text-gray-300">
        Empresa: {companyName}{companyCnpj ? ` • CNPJ: ${companyCnpj}` : ''}
      </p>
      <p className="mb-6 text-sm text-gray-400">
        Relatório de produtos com informações tributárias IBS/CBS.
      </p>

      <div className="mb-6 flex flex-col gap-3 lg:flex-row lg:items-end">
        <div className="w-full lg:w-48">
          <label className="block text-sm text-gray-400 mb-1">NCM</label>
          <input
            type="text"
            value={ncm}
            onChange={(event) => setNcm(event.target.value)}
            placeholder="Filtrar por NCM"
            className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors"
          />
        </div>
        <div className="w-full lg:w-48">
          <label className="block text-sm text-gray-400 mb-1">CEST</label>
          <input
            type="text"
            value={cest}
            onChange={(event) => setCest(event.target.value)}
            placeholder="Filtrar por CEST"
            className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors"
          />
        </div>
        <div className="w-full lg:w-56">
          <label className="block text-sm text-gray-400 mb-1">Filtro de valores</label>
          <select
            value={semValor}
            onChange={(event) => setSemValor(event.target.value as '' | 'todos' | 'ibs' | 'cbs')}
            className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors"
          >
            <option value="">Todos os produtos</option>
            <option value="todos">Sem valores IBS/CBS</option>
            <option value="ibs">Sem valores IBS</option>
            <option value="cbs">Sem valores CBS</option>
          </select>
        </div>
        <div className="flex items-end gap-3">
          <Button onClick={fetchData} loading={loading}>Consultar</Button>
          <Button onClick={exportPDF} loading={exportingPdf} disabled={data.length === 0 || loading} variant="outline">Exportar PDF</Button>
          <Button onClick={exportExcel} loading={exportingExcel} disabled={data.length === 0 || loading} variant="outline">Exportar Excel</Button>
          <Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={data.length === 0 || loading} variant="secondary">Enviar WhatsApp</Button>
        </div>
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">{error}</div>}

      <div className="mb-6 grid gap-4 sm:grid-cols-1 md:grid-cols-3">
        <Card variant="info"><p className="text-sm text-gray-400">Produtos encontrados</p><p className="mt-1 text-xl font-semibold text-white">{data.length}</p></Card>
        <Card variant="warning"><p className="text-sm text-gray-400">Filtro NCM</p><p className="mt-1 text-xl font-semibold text-white">{ncm || '-'}</p></Card>
        <Card variant="success"><p className="text-sm text-gray-400">Filtro CEST</p><p className="mt-1 text-xl font-semibold text-white">{cest || '-'}</p></Card>
      </div>

      <Card title="Produtos">
        <DataTable
          columns={[
            { key: 'CODIGO', label: 'Código' },
            { key: 'CODBARRA', label: 'Código de Barras' },
            { key: 'DESCRICAO', label: 'Descrição' },
            { key: 'NCM', label: 'NCM' },
            { key: 'CEST', label: 'CEST' },
            { key: 'TIPOICMS', label: 'Tipo ICMS' },
            { key: 'ENT_CST', label: 'ENT CST' },
            { key: 'IBSCBS_CST', label: 'IBS/CBS CST' },
            { key: 'IBSCBS_CCLASSTRIB', label: 'IBS/CBS C. Class. Trib.' },
            { key: 'IBS_PIBSUF', label: 'IBS PIBSUF' },
            { key: 'IBS_PREDALIQ', label: 'IBS % Red. Alíq.', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'CBS_PCBS', label: 'CBS PCBS' },
            { key: 'IBS_PALIQEFET', label: 'IBS % Alíq. Efet.', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'CBS_PALIQEFET', label: 'CBS % Alíq. Efet.', align: 'right', render: (value) => fmtNumber(value) },
            { key: 'CBS_PREDALIQ', label: 'CBS % Red. Alíq.', align: 'right', render: (value) => fmtNumber(value) },
          ]}
          data={paginatedData as unknown as Record<string, unknown>[]}
          loading={loading}
          emptyMessage="Clique em Consultar para listar produtos IBS/CBS."
          compact
        />

        {data.length > 0 && (
          <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-gray-800 pt-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-400">Itens por página:</span>
              <select
                value={pageSize}
                onChange={(event) => { setPageSize(Number(event.target.value)); setCurrentPage(1); }}
                className="bg-gray-800 border border-gray-700 text-white rounded-lg px-2 py-1 text-xs focus:border-blue-500 focus:outline-none"
              >
                {[10, 20, 50, 100].map((size) => (
                  <option key={size} value={size}>{size}</option>
                ))}
              </select>
              <span className="text-xs text-gray-400">{data.length} produto(s) — página {currentPage} de {totalPages}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} disabled={currentPage === 1}>Anterior</Button>
              <Button size="sm" variant="outline" onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages}>Próxima</Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
