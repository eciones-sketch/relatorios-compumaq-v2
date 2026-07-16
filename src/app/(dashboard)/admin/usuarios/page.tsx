'use client';

import { useCallback, useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DataTable } from '@/components/ui/DataTable';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';

interface UsuarioAdmin {
  id: number;
  nome: string;
  usuario: string;
  tipo: 'admin';
  created_at: string;
}

export default function UsuariosPage() {
  const [usuarios, setUsuarios] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    nome: '',
    usuario: '',
    senha: '',
    tipo: 'admin',
  });

  const fetchUsuarios = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/admin/usuarios');
      if (res.ok) {
        const json = await res.json();
        setUsuarios((json.usuarios || []).map((usuario: UsuarioAdmin) => ({
          ...usuario,
          usuario: usuario.usuario || usuario.nome,
        })));
      }
    } catch {
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUsuarios();
  }, [fetchUsuarios]);

  function resetForm() {
    setForm({
      nome: '',
      usuario: '',
      senha: '',
      tipo: 'admin',
    });
    setEditingId(null);
    setError('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError('');

    try {
      const payload = {
        id: editingId,
        nome: form.nome.trim(),
        usuario: form.usuario.trim(),
        senha: form.senha,
        tipo: 'admin',
      };

      const res = await fetch('/api/admin/usuarios', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Erro ao salvar usuário');
      }

      setShowModal(false);
      resetForm();
      fetchUsuarios();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao salvar usuário');
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(usuario: UsuarioAdmin) {
    if (!window.confirm(`Deseja excluir o usuário "${usuario.nome}"?`)) {
      return;
    }

    try {
      const res = await fetch(`/api/admin/usuarios?id=${usuario.id}`, {
        method: 'DELETE',
      });

      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Erro ao excluir usuário');
      }

      fetchUsuarios();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao excluir usuário');
    }
  }

  function handleEdit(usuario: UsuarioAdmin) {
    setEditingId(usuario.id);
    setForm({
      nome: usuario.nome,
      usuario: usuario.usuario,
      senha: '',
      tipo: 'admin',
    });
    setError('');
    setShowModal(true);
  }

  const columns = [
    { key: 'nome', label: 'Nome' },
    { key: 'usuario', label: 'Usuário' },
    { key: 'tipo', label: 'Tipo' },
    {
      key: 'created_at',
      label: 'Data criação',
      render: (value: unknown) => String(value ?? '').replace('T', ' ').slice(0, 19),
    },
    {
      key: 'acoes',
      label: 'Ações',
      render: (_: unknown, row: Record<string, unknown>) => (
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => handleEdit(row as unknown as UsuarioAdmin)}>Editar</Button>
          <Button variant="danger" onClick={() => handleDelete(row as unknown as UsuarioAdmin)}>Excluir</Button>
        </div>
      ),
      align: 'right' as const,
    },
  ];

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-semibold text-white">Usuários</h1>
        <Button onClick={() => { resetForm(); setShowModal(true); }}>Novo Usuário</Button>
      </div>
      {error && (
        <div className="mb-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">
          {error}
        </div>
      )}
      <Card>
        <DataTable columns={columns} data={usuarios} loading={loading} emptyMessage="Nenhum usuário admin cadastrado" />
      </Card>

      <Modal open={showModal} onClose={() => { setShowModal(false); resetForm(); }} title={editingId ? 'Editar Usuário' : 'Novo Usuário'}>
        <form onSubmit={handleSave} className="space-y-4">
          {error && <div className="p-3 bg-red-900/30 border border-red-800 rounded-lg text-red-400 text-sm">{error}</div>}
          <Input
            label="Nome"
            name="nome"
            required
            value={form.nome}
            onChange={e => setForm(f => ({ ...f, nome: e.target.value }))}
            placeholder="Nome do usuário"
          />
          <Input
            label="Usuário"
            name="usuario"
            required
            value={form.usuario}
            onChange={e => setForm(f => ({ ...f, usuario: e.target.value }))}
            placeholder="Login do usuário"
          />
          <Input
            label="Senha"
            name="senha"
            type="password"
            required={!editingId}
            value={form.senha}
            onChange={e => setForm(f => ({ ...f, senha: e.target.value }))}
            placeholder={editingId ? 'Preencha para alterar' : 'Senha do usuário'}
          />
          <Input label="Tipo" name="tipo" value="admin" disabled />
          <div className="flex justify-end gap-3 pt-4">
            <Button variant="ghost" type="button" onClick={() => { setShowModal(false); resetForm(); }}>Cancelar</Button>
            <Button type="submit" loading={saving}>Salvar</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}