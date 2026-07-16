'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface SidebarProps {
  isOpen: boolean;
  onToggle: () => void;
}

const menuItems = [
  { label: 'Dashboard', icon: '🏠', href: '/' },
  { label: 'Resumo Financeiro', icon: '📈', href: '/relatorios/resumo-financeiro' },
  {
    label: 'Vendas', icon: '💰', href: '/relatorios/vendas',
    submenu: [
      { label: 'Vendas', href: '/relatorios/vendas' },
      { label: 'Vendas Detalhado', href: '/relatorios/vendas-detalhado' },
      { label: 'Vendas por Forma Pagamento', href: '/relatorios/vendas-formapagto' },
      { label: 'Vendas Totais Forma Pagamento', href: '/relatorios/vendas-totais-formapagto' },
      { label: 'Vendas Cliente+Forma Pagamento', href: '/relatorios/vendas-cliente-formapagto' },
      { label: 'Fechamento Caixa por Operador', href: '/relatorios/fechamento-caixa-operador' },
    ],
  },
  {
    label: 'Produtos', icon: '📦', href: '/relatorios/produtos-mais-vendidos',
    submenu: [
      { label: 'Produtos Mais Vendidos', href: '/relatorios/produtos-mais-vendidos' },
      { label: 'Produtos Menos Vendidos', href: '/relatorios/produtos-menos-vendidos' },
      { label: 'Movimentação de Produtos', href: '/relatorios/produtos-movimentacao' },
      { label: 'Produtos Sem Preço de Venda', href: '/relatorios/produtos-sem-preco-venda' },
      { label: 'Produtos Sem Preço de Custo', href: '/relatorios/produtos-sem-preco-custo' },
      { label: 'Produtos Sem NCM', href: '/relatorios/produtos-sem-ncm' },
      { label: 'Produtos IBS/CBS', href: '/relatorios/produtos-ibs-cbs' },
    ],
  },
  {
    label: 'Contas a Receber', icon: '🧾', href: '/relatorios/contas-receber',
    submenu: [
      { label: 'Contas a Receber', href: '/relatorios/contas-receber' },
      { label: 'Contas a Receber por Cliente', href: '/relatorios/contas-receber-cliente' },
      { label: 'Contas Recebidas', href: '/relatorios/contas-recebidas' },
    ],
  },
  {
    label: 'Contas a Pagar', icon: '💸', href: '/relatorios/contas-pagar',
    submenu: [
      { label: 'Contas a Pagar', href: '/relatorios/contas-pagar' },
      { label: 'Contas a Pagar por Fornecedor', href: '/relatorios/contas-pagar-fornecedor' },
      { label: 'Contas Pagas', href: '/relatorios/contas-pagas' },
    ],
  },
  { label: 'Clientes', icon: '👥', href: '/relatorios/clientes' },
  { label: 'Orçamentos', icon: '📋', href: '/relatorios/orcamentos' },
  {
    label: 'Ordens de Serviço', icon: '🛠️', href: '/relatorios/os',
    submenu: [
      { label: 'OS', href: '/relatorios/os' },
      { label: 'OS por Período', href: '/relatorios/os-periodo' },
      { label: 'Ranking Produtos/Serviços OS', href: '/relatorios/os-ranking' },
    ],
  },
  {
    label: 'Admin', icon: '⚙️', href: '/admin',
    submenu: [
      { label: 'Empresas', href: '/admin/empresas' },
      { label: 'Usuários', href: '/admin/usuarios' },
      { label: 'Atualizar IBS/CBS', href: '/admin/atualizar-ibs-cbs' },
      { label: 'Backup', href: '/admin/backup' },
    ],
  },
];

export function Sidebar({ isOpen, onToggle }: SidebarProps) {
  const pathname = usePathname();
  const [expandedMenus, setExpandedMenus] = useState<string[]>(['Vendas', 'Produtos', 'Contas a Receber', 'Contas a Pagar', 'Ordens de Serviço']);
  const [userTipo, setUserTipo] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/auth/session')
      .then(async response => {
        if (!response.ok) {
          return null;
        }

        return response.json();
      })
      .then(data => {
        setUserTipo(data?.authenticated ? data.user?.tipo ?? null : null);
      })
      .catch(() => {
        setUserTipo(null);
      });
  }, []);

  const toggleSubmenu = (label: string) => {
    setExpandedMenus(prev =>
      prev.includes(label) ? prev.filter(l => l !== label) : [...prev, label]
    );
  };

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + '/');
  const visibleMenuItems = useMemo(
    () => menuItems.filter(item => item.label !== 'Admin' || userTipo === 'admin'),
    [userTipo]
  );

  return (
    <aside
      className={`hidden md:flex md:flex-col fixed top-0 left-0 h-screen bg-gray-900 border-r border-gray-800 z-40 transition-all duration-300 ${
        isOpen ? 'w-64' : 'w-16'
      }`}
    >
      <div className={`flex h-16 items-center border-b border-gray-800 ${isOpen ? 'px-4' : 'px-2 justify-center'}`}>
        {isOpen ? (
          <div className="flex items-center gap-3 rounded-xl bg-gray-950/80 px-3 py-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white">
              C
            </div>
            <div>
              <p className="text-xs font-semibold tracking-[0.22em] text-white">COMPUMAQ</p>
              <p className="text-[10px] uppercase tracking-[0.22em] text-blue-300">Relatórios</p>
            </div>
          </div>
        ) : (
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-sm font-bold text-white">
            C
          </div>
        )}
      </div>

      <nav className="flex-1 overflow-y-auto py-4">
        {visibleMenuItems.map(item => {
          const hasSubmenu = item.submenu && item.submenu.length > 0;
          const active = hasSubmenu
            ? item.submenu!.some(sub => isActive(sub.href))
            : isActive(item.href);
          const expanded = expandedMenus.includes(item.label);

          return (
            <div key={item.label}>
              {hasSubmenu ? (
                <button
                  onClick={() => isOpen ? toggleSubmenu(item.label) : onToggle()}
                  className={`flex items-center w-full h-11 transition-colors ${
                    active ? 'bg-blue-600/20 text-white border-l-2 border-blue-500' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                  } ${isOpen ? 'px-4 gap-3' : 'px-0 justify-center'}`}
                >
                  <span className="text-lg">{item.icon}</span>
                  {isOpen && (
                    <>
                      <span className="flex-1 text-left text-sm">{item.label}</span>
                      <span className={`text-xs transition-transform ${expanded ? 'rotate-180' : ''}`}>▾</span>
                    </>
                  )}
                </button>
              ) : (
                <Link
                  href={item.href}
                  className={`flex items-center h-11 transition-colors ${
                    active ? 'bg-blue-600/20 text-white border-l-2 border-blue-500' : 'text-gray-400 hover:bg-gray-800 hover:text-gray-200'
                  } ${isOpen ? 'px-4 gap-3' : 'px-0 justify-center'}`}
                >
                  <span className="text-lg">{item.icon}</span>
                  {isOpen && <span className="text-sm">{item.label}</span>}
                </Link>
              )}

              {hasSubmenu && isOpen && expanded && (
                <div className="bg-gray-950/50">
                  {item.submenu!.map(sub => (
                    <Link
                      key={sub.href}
                      href={sub.href}
                      className={`flex items-center h-10 pl-12 pr-4 text-sm transition-colors ${
                        pathname === sub.href ? 'text-blue-400 bg-blue-600/10' : 'text-gray-500 hover:text-gray-300 hover:bg-gray-800/50'
                      }`}
                    >
                      {sub.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>
    </aside>
  );
}