'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

interface HeaderProps {
  onMenuClick: () => void;
  sidebarOpen: boolean;
}

export function Header({ onMenuClick, sidebarOpen }: HeaderProps) {
  const router = useRouter();
  const [userName, setUserName] = useState('');

  useEffect(() => {
    fetch('/api/auth/session')
      .then(async r => {
        if (!r.ok) {
          return null;
        }
        return r.json();
      })
      .then(d => { if (d?.authenticated) setUserName(d.user.nome || d.user.codigo); })
      .catch(() => {});
  }, []);

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <header
      className={`fixed top-0 right-0 z-50 h-16 bg-gray-900 border-b border-gray-800 flex items-center justify-between px-4 transition-all duration-300 left-0 ${
        sidebarOpen ? 'md:left-64' : 'md:left-16'
      }`}
    >
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="hidden md:flex items-center justify-center w-9 h-9 rounded-lg hover:bg-gray-800 text-gray-400 hover:text-white transition-colors"
          aria-label="Toggle sidebar"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <h2 className="text-sm font-medium text-gray-200">Sistema de Relatórios</h2>
      </div>

      <div className="flex items-center gap-3">
        {userName && <span className="text-sm text-gray-400">{userName}</span>}
        <button
          onClick={handleLogout}
          className="px-3 py-1.5 text-sm text-gray-400 hover:text-white hover:bg-gray-800 rounded-lg transition-colors"
        >
          Sair
        </button>
      </div>
    </header>
  );
}