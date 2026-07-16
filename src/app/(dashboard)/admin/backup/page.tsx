'use client';

import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

interface BackupItem {
  nome: string;
  tamanho: string;
  tamanhoBytes: number;
  criadoEm: string;
  tipo: 'banco' | 'sistema' | 'outro';
}

interface ActionState {
  loading: boolean;
  message: string;
  error: string;
}

const initialActionState: ActionState = {
  loading: false,
  message: '',
  error: '',
};

export default function BackupPage() {
  const [backups, setBackups] = useState<BackupItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [databaseAction, setDatabaseAction] = useState<ActionState>(initialActionState);
  const [systemAction, setSystemAction] = useState<ActionState>(initialActionState);
  const [listError, setListError] = useState('');

  async function fetchBackups() {
    setLoadingList(true);
    setListError('');

    try {
      const res = await fetch('/api/admin/backup');
      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.error || 'Erro ao listar backups');
      }

      setBackups(json.backups || []);
    } catch (error) {
      setListError(error instanceof Error ? error.message : 'Erro ao listar backups');
    } finally {
      setLoadingList(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      fetchBackups();
    });
  }, []);

  async function handleBackup(tipo: 'banco' | 'sistema') {
    const setState = tipo === 'banco' ? setDatabaseAction : setSystemAction;

    setState({
      loading: true,
      message: '',
      error: '',
    });

    try {
      const res = await fetch('/api/admin/backup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tipo }),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Erro ao criar backup');
      }

      setState({
        loading: false,
        message: `Backup criado com sucesso: ${json.arquivo} (${json.tamanho})`,
        error: '',
      });

      fetchBackups();
    } catch (error) {
      setState({
        loading: false,
        message: '',
        error: error instanceof Error ? error.message : 'Erro ao criar backup',
      });
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Backup</h1>
        <p className="mt-2 text-sm text-gray-400">
          Gere backups do banco PostgreSQL e do sistema completo. Acesso restrito a administradores.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-white">Backup Banco de Dados Postgres</h2>
            <p className="text-sm text-gray-400">
              Gera um dump SQL do PostgreSQL no diretório de backup configurado no servidor.
            </p>
          </div>
          <Button size="lg" className="w-full min-h-16" loading={databaseAction.loading} onClick={() => handleBackup('banco')}>
            Backup Banco
          </Button>
          {databaseAction.message && (
            <div className="rounded-lg border border-emerald-800 bg-emerald-900/30 p-3 text-sm text-emerald-400">
              {databaseAction.message}
            </div>
          )}
          {databaseAction.error && (
            <div className="rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">
              {databaseAction.error}
            </div>
          )}
        </Card>

        <Card className="space-y-4">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-white">Backup Sistema</h2>
            <p className="text-sm text-gray-400">
              Compacta o diretório do sistema excluindo <code>node_modules</code> e <code>.next/cache</code>.
            </p>
          </div>
          <Button size="lg" className="w-full min-h-16" loading={systemAction.loading} onClick={() => handleBackup('sistema')}>
            Backup Sistema
          </Button>
          {systemAction.message && (
            <div className="rounded-lg border border-emerald-800 bg-emerald-900/30 p-3 text-sm text-emerald-400">
              {systemAction.message}
            </div>
          )}
          {systemAction.error && (
            <div className="rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">
              {systemAction.error}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-white">Backups existentes</h2>
            <p className="mt-1 text-sm text-gray-400">Arquivos encontrados no diretório de destino do servidor.</p>
          </div>
          <Button variant="outline" onClick={fetchBackups} loading={loadingList}>
            Atualizar
          </Button>
        </div>

        {listError && (
          <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">
            {listError}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-800 text-sm">
            <thead>
              <tr className="text-left text-gray-400">
                <th className="px-4 py-3 font-medium">Arquivo</th>
                <th className="px-4 py-3 font-medium">Tipo</th>
                <th className="px-4 py-3 font-medium">Tamanho</th>
                <th className="px-4 py-3 font-medium">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-800">
              {!loadingList && backups.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                    Nenhum backup encontrado.
                  </td>
                </tr>
              )}
              {loadingList && (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-gray-500">
                    Carregando backups...
                  </td>
                </tr>
              )}
              {backups.map(backup => (
                <tr key={`${backup.nome}-${backup.criadoEm}`} className="text-gray-200">
                  <td className="px-4 py-3 font-medium">{backup.nome}</td>
                  <td className="px-4 py-3 capitalize">{backup.tipo}</td>
                  <td className="px-4 py-3">{backup.tamanho}</td>
                  <td className="px-4 py-3">{new Date(backup.criadoEm).toLocaleString('pt-BR')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}