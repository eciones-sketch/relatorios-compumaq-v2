'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<'empresa' | 'admin'>('empresa');
  const [identifier, setIdentifier] = useState('');
  const [senha, setSenha] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const isEmpresaTab = activeTab === 'empresa';
  const fieldLabel = isEmpresaTab ? 'CNPJ' : 'Usuário';
  const fieldPlaceholder = isEmpresaTab ? '00.000.000/0001-00' : 'admin';
  const fieldName = isEmpresaTab ? 'cnpj' : 'usuario';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const payload = isEmpresaTab
      ? { cnpj: identifier, senha }
      : { usuario: identifier, senha };

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Erro ao fazer login');
        return;
      }

      router.push('/');
      router.refresh();
    } catch {
      setError('Erro de conexão');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-8">
          <div className="mb-6 flex justify-center">
            <div className="mb-4 flex items-center gap-4 rounded-2xl border border-blue-500/20 bg-gray-950/80 px-6 py-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-lg font-bold text-white">
                C
              </div>
              <div>
                <p className="text-lg font-semibold tracking-[0.24em] text-white">COMPUMAQ</p>
                <p className="text-xs uppercase tracking-[0.3em] text-blue-300">Relatórios</p>
              </div>
            </div>
          </div>
          <h1 className="text-2xl font-semibold text-white text-center">Acesso ao Sistema</h1>
          <p className="text-sm text-gray-400 text-center mt-2">Sistema de Relatórios Compumaq</p>

          {error && (
            <div className="mt-4 p-3 bg-red-900/30 border border-red-800 rounded-lg text-sm text-red-400">
              {error}
            </div>
          )}

          <div className="mt-8 grid grid-cols-2 rounded-lg bg-gray-800 p-1">
            <button
              type="button"
              onClick={() => {
                setActiveTab('empresa');
                setIdentifier('');
                setSenha('');
                setError('');
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                isEmpresaTab ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
              }`}
            >
              Empresa
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('admin');
                setIdentifier('admin');
                setSenha('');
                setError('');
              }}
              className={`rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                !isEmpresaTab ? 'bg-blue-600 text-white' : 'text-gray-300 hover:text-white'
              }`}
            >
              Administrador
            </button>
          </div>

          <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
            <div>
              <label htmlFor="identifier" className="block text-sm text-gray-400 mb-1">{fieldLabel}</label>
              <input
                id="identifier"
                type="text"
                name={fieldName}
                value={identifier}
                onChange={e => setIdentifier(e.target.value)}
                placeholder={fieldPlaceholder}
                autoComplete={isEmpresaTab ? 'username' : 'username'}
                required
                className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2.5 text-sm placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="senha" className="block text-sm text-gray-400 mb-1">Senha</label>
              <input
                id="senha"
                type="password"
                name="senha"
                value={senha}
                onChange={e => setSenha(e.target.value)}
                placeholder="Digite a senha"
                autoComplete="current-password"
                required
                className="w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2.5 text-sm placeholder-gray-500 focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-2.5 rounded-lg transition-colors mt-2 flex items-center justify-center gap-2"
            >
              {loading && (
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
              )}
              {loading ? 'Entrando...' : 'Entrar'}
            </button>
          </form>

        </div>
      </div>
    </div>
  );
}