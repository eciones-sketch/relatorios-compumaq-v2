'use client';

import { useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { useReportExport } from '@/hooks/useReportExport';

export default function ClientesPage() {
  const [search, setSearch] = useState('');
  const [data, setData] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function fetch_data() {
    setLoading(true); setError('');
    try {
      const params = search ? `?search=${encodeURIComponent(search)}` : '';
      const res = await fetch(`/api/relatorios/clientes${params}`);
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Erro ${res.status}`);
      const json = await res.json();
      setData(json.rows || []);
    } catch (e) { setError(e instanceof Error ? e.message : 'Erro'); }
    finally { setLoading(false); }
  }

  const columns = [
    { key: 'CODIGO', label: 'Código' },
    { key: 'NOME', label: 'Nome' },
    { key: 'CNPJ_CPF', label: 'CNPJ/CPF' },
    { key: 'CIDADE', label: 'Cidade' },
    { key: 'FONE', label: 'Telefone' },
    { key: 'CELULAR', label: 'Celular' },
  ];

  const { exportPDF, shareWhatsApp, exportingPdf, sharingWhatsApp } = useReportExport({
    title: 'Clientes',
    period: search ? `Filtro: ${search}` : 'Sem filtro',
    fileName: 'clientes',
    columns: [
      { key: 'CODIGO', label: 'Código' },
      { key: 'NOME', label: 'Nome' },
      { key: 'CNPJ_CPF', label: 'CNPJ/CPF' },
      { key: 'CIDADE', label: 'Cidade' },
      { key: 'FONE', label: 'Telefone' },
      { key: 'CELULAR', label: 'Celular' },
    ],
    data,
  });

  return (
    <div>
      <h1 className="text-2xl font-semibold text-white mb-6">Clientes</h1>
      <div className="flex flex-col sm:flex-row gap-3 mb-6">
        <Input name="search" placeholder="Buscar por nome, CNPJ ou código..." value={search} onChange={e => setSearch(e.target.value)} />
        <div className="flex items-end gap-3"><Button onClick={fetch_data} loading={loading}>Buscar</Button><Button onClick={exportPDF} loading={exportingPdf} disabled={data.length === 0 || loading} variant="outline">Exportar PDF</Button><Button onClick={shareWhatsApp} loading={sharingWhatsApp} disabled={data.length === 0 || loading} variant="secondary">WhatsApp</Button></div>
      </div>
      {error && <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
      <Card><DataTable columns={columns} data={data} loading={loading} emptyMessage="Clique em Buscar para listar clientes" /></Card>
    </div>
  );
}