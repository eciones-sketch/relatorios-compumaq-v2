'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface Empresa {
  id: number;
  codigo: string;
  nome: string;
  cnpj?: string | null;
  ativa: number;
}

interface UpdateResult {
  success: boolean;
  summary?: {
    receivedRows: number;
    validRows: number;
    skippedRowsCount: number;
    matchedProducts: number;
    updatedProducts: number;
    notMatchedCount: number;
  };
  skippedRows?: Array<{ index: number; reason: string }>;
  notMatched?: Array<{ ncm: string; cest: string; sourceRow: number }>;
  updatableFields?: string[];
}

export default function AtualizarIbsCbsPage() {
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaId, setEmpresaId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loadingEmpresas, setLoadingEmpresas] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [result, setResult] = useState<UpdateResult | null>(null);

  const fetchEmpresas = useCallback(async () => {
    setLoadingEmpresas(true);
    try {
      const response = await fetch('/api/admin/empresas');
      const json = await response.json();
      if (!response.ok) {
        throw new Error(json?.error || 'Erro ao carregar empresas');
      }
      const rows = Array.isArray(json?.empresas) ? json.empresas : [];
      const activeRows = rows
        .filter((empresa: Empresa) => Number(empresa.ativa) === 1)
        .sort((a: Empresa, b: Empresa) => String(a.codigo).localeCompare(String(b.codigo)));
      setEmpresas(activeRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar empresas');
    } finally {
      setLoadingEmpresas(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      fetchEmpresas();
    });
  }, [fetchEmpresas]);

  const selectedEmpresa = useMemo(
    () => empresas.find((empresa) => String(empresa.id) === empresaId) || null,
    [empresas, empresaId]
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSuccessMessage('');
    setResult(null);

    if (!empresaId) {
      setError('Selecione uma empresa.');
      return;
    }

    if (!file) {
      setError('Selecione a planilha Excel.');
      return;
    }

    setUpdating(true);
    try {
      const formData = new FormData();
      formData.append('empresaId', empresaId);
      formData.append('file', file);

      const response = await fetch('/api/admin/atualizar-ibs-cbs', {
        method: 'POST',
        body: formData,
      });

      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(json?.error || `Erro ${response.status} ao atualizar IBS/CBS`);
      }

      setResult(json?.result || null);
      setSuccessMessage(
        `Atualização concluída para ${json?.empresa?.nome || 'empresa selecionada'} com ${json?.result?.summary?.updatedProducts ?? 0} produto(s) atualizado(s).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar IBS/CBS');
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Atualizar IBS/CBS</h1>
        <p className="mt-2 text-sm text-gray-400">
          Selecione a empresa, importe a planilha Excel e atualize os produtos por NCM + CEST.
        </p>
      </div>

      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="w-full">
              <label className="mb-1 block text-sm text-gray-400">Empresa</label>
              <select
                value={empresaId}
                onChange={(event) => setEmpresaId(event.target.value)}
                className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-blue-500 focus:outline-none"
                disabled={loadingEmpresas || updating}
                required
              >
                <option value="">{loadingEmpresas ? 'Carregando empresas...' : 'Selecione a empresa'}</option>
                {empresas.map((empresa) => (
                  <option key={empresa.id} value={String(empresa.id)}>
                    {empresa.codigo} - {empresa.nome}
                  </option>
                ))}
              </select>
            </div>

            <div className="w-full">
              <label className="mb-1 block text-sm text-gray-400">Planilha Excel</label>
              <input
                type="file"
                accept=".xlsx,.xls"
                onChange={(event) => setFile(event.target.files?.[0] || null)}
                className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white file:mr-3 file:rounded-md file:border-0 file:bg-blue-600 file:px-3 file:py-1.5 file:text-white hover:file:bg-blue-700"
                disabled={updating}
                required
              />
            </div>
          </div>

          {selectedEmpresa && (
            <div className="rounded-lg border border-blue-900/60 bg-blue-950/20 p-3 text-sm text-blue-200">
              Empresa selecionada: <strong>{selectedEmpresa.nome}</strong>{' '}
              ({selectedEmpresa.codigo})
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={updating} disabled={loadingEmpresas || updating}>
              Atualizar IBS/CBS
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEmpresaId('');
                setFile(null);
                setResult(null);
                setError('');
                setSuccessMessage('');
              }}
              disabled={updating}
            >
              Limpar
            </Button>
          </div>
        </form>
      </Card>

      {error && (
        <div className="rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">
          {error}
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-emerald-800 bg-emerald-900/30 p-3 text-sm text-emerald-400">
          {successMessage}
        </div>
      )}

      {result?.summary && (
        <Card title="Resumo da atualização">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Linhas recebidas: <strong className="text-white">{result.summary.receivedRows}</strong>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Linhas válidas: <strong className="text-white">{result.summary.validRows}</strong>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Produtos atualizados: <strong className="text-white">{result.summary.updatedProducts}</strong>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Produtos encontrados: <strong className="text-white">{result.summary.matchedProducts}</strong>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Linhas ignoradas: <strong className="text-white">{result.summary.skippedRowsCount}</strong>
            </div>
            <div className="rounded-lg border border-gray-800 bg-gray-950/50 p-3 text-sm text-gray-300">
              Sem correspondência: <strong className="text-white">{result.summary.notMatchedCount}</strong>
            </div>
          </div>

          {Array.isArray(result.updatableFields) && result.updatableFields.length > 0 && (
            <p className="mt-4 text-xs text-gray-400">
              Campos atualizados: {result.updatableFields.join(', ')}
            </p>
          )}
        </Card>
      )}
    </div>
  );
}