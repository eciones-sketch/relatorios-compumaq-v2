'use client';

import { useState, useEffect, useCallback } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { DataTable } from '@/components/ui/DataTable';
import { Modal } from '@/components/ui/Modal';

interface Empresa {
  id: number;
  codigo: string;
  nome: string;
  cnpj: string;
  fb_host: string;
  fb_port: number;
  fb_database: string;
  fb_user: string;
  fb_password: string;
  ativa: number;
  created_at: string;
}

export default function EmpresasPage() {
  const [empresas, setEmpresas] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState({
    codigo: '',
    nome: '',
    cnpj: '',
    senha: '',
    fb_host: '192.168.32.10',
    fb_port: '3050',
    fb_database: 'TREINAMENTO',
    fb_user: 'SYSDBA',
    fb_password: 'masterkey',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const fetchEmpresas = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/empresas');
      if (res.ok) {
        const json = await res.json();
        setEmpresas(json.empresas || []);
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchEmpresas();
  }, [fetchEmpresas]);

  function resetForm() {
    setForm({
      codigo: '',
      nome: '',
      cnpj: '',
      senha: '',
      fb_host: '192.168.32.10',
      fb_port: '3050',
      fb_database: 'TREINAMENTO',
      fb_user: 'SYSDBA',
      fb_password: 'masterkey',
    });
    setEditingId(null);
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');

    try {
      const res = await fetch('/api/admin/empresas', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: editingId, ...form, fb_port: Number(form.fb_port) }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Erro');
      }

      setShowModal(false);
      resetForm();
      fetchEmpresas();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro');
    } finally {
      setSaving(false);
    }
  }

  function handleEdit(empresa: Empresa) {
    setEditingId(empresa.id);
    setForm({
      codigo: empresa.codigo,
      nome: empresa.nome,
      cnpj: empresa.cnpj || '',
      senha: '',
      fb_host: empresa.fb_host,
      fb_port: String(empresa.fb_port),
      fb_database: empresa.fb_database,
      fb_user: empresa.fb_user || 'SYSDBA',
      fb_password: empresa.fb_password || 'masterkey',
    });
    setError('');
    setShowModal(true);
  }

  const columns = [
    { key: 'codigo', label: 'Código' },
    { key: 'nome', label: 'Nome' },
    { key: 'cnpj', label: 'CNPJ' },
    { key: 'fb_host', label: 'Host Firebird' },
    { key: 'fb_database', label: 'Database' },
    {
      key: 'ativa',
      label: 'Status',
      render: (v: unknown) => (
        <span className={`text-xs px-2 py-1 rounded-full ${Number(v) === 1 ? 'bg-emerald-900/50 text-emerald-400' : 'bg-red-900/50 text-red-400'}`}>
          {Number(v) === 1 ? 'Ativa' : 'Inativa'}
        </span>
      ),
    },
    {
      key: 'acoes',
      label: 'Ações',
      render: (_: unknown, row: Record<string, unknown>) => (
        <Button variant="ghost" onClick={() => handleEdit(row as unknown as Empresa)}>Editar</Button>
      ),
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-white">Empresas</h1>
        <Button onClick={() => { resetForm(); setShowModal(true); }}>Nova Empresa</Button>
      </div>
      <Card><DataTable columns={columns} data={empresas} loading={loading} emptyMessage="Nenhuma empresa cadastrada" /></Card>

      <Modal open={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editingId ? 'Editar Empresa' : 'Nova Empresa'} size="lg">
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="Código" name="codigo" required value={form.codigo} onChange={e => setForm(f => ({ ...f, codigo: e.target.value }))} placeholder="Ex: 001" />
            <Input label="Nome" name="nome" required value={form.nome} onChange={e => setForm(f => ({ ...f, nome: e.target.value }))} placeholder="Nome da empresa" />
          </div>
          <Input label="CNPJ" name="cnpj" value={form.cnpj} onChange={e => setForm(f => ({ ...f, cnpj: e.target.value }))} placeholder="00.000.000/0001-00" />
          <Input label="Senha" name="senha" type="password" required={!editingId} value={form.senha} onChange={e => setForm(f => ({ ...f, senha: e.target.value }))} placeholder={editingId ? 'Preencha para alterar' : 'Senha da empresa'} />
          <div className="border-t border-gray-800 pt-4 mt-4">
            <p className="text-sm font-medium text-gray-300 mb-3">Conexão Firebird</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Host" name="fb_host" required value={form.fb_host} onChange={e => setForm(f => ({ ...f, fb_host: e.target.value }))} />
              <Input label="Porta" name="fb_port" required value={form.fb_port} onChange={e => setForm(f => ({ ...f, fb_port: e.target.value }))} />
              <Input label="Database" name="fb_database" required value={form.fb_database} onChange={e => setForm(f => ({ ...f, fb_database: e.target.value }))} />
              <Input label="Usuário FB" name="fb_user" required value={form.fb_user} onChange={e => setForm(f => ({ ...f, fb_user: e.target.value }))} />
              <Input label="Senha FB" name="fb_password" type="password" required value={form.fb_password} onChange={e => setForm(f => ({ ...f, fb_password: e.target.value }))} />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="ghost" type="button" onClick={() => { setShowModal(false); resetForm(); }}>Cancelar</Button>
            <Button type="submit" loading={saving}>Salvar</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}