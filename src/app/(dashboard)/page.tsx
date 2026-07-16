import Link from 'next/link';
import { getSession } from '@/lib/auth';
import { redirect } from 'next/navigation';
import { Card } from '@/components/ui/Card';

const dashboardLinks = [
  {
    href: '/relatorios/resumo-financeiro',
    title: 'Resumo Financeiro',
    variant: 'info' as const,
    description: 'Visão consolidada de receber, pagar, caixa e banco',
  },
  {
    href: '/relatorios/vendas',
    title: 'Vendas',
    variant: 'success' as const,
    description: 'Relatórios de vendas por período, cliente e forma de pagamento',
  },
  {
    href: '/relatorios/contas-receber',
    title: 'Contas a Receber',
    variant: 'success' as const,
    description: 'Pendentes, recebidas e agrupadas por cliente',
  },
  {
    href: '/relatorios/contas-pagar',
    title: 'Contas a Pagar',
    variant: 'danger' as const,
    description: 'Detalhado por período, fornecedor e vencimento',
  },
  {
    href: '/relatorios/clientes',
    title: 'Clientes',
    variant: 'default' as const,
    description: 'Cadastro resumido e completo',
  },
  {
    href: '/relatorios/orcamentos',
    title: 'Orçamentos',
    variant: 'warning' as const,
    description: 'Total por forma de pagamento, detalhado e por cliente',
  },
  {
    href: '/relatorios/os',
    title: 'Ordens de Serviço',
    variant: 'info' as const,
    description: 'Abertas, fechadas, ranking de peças e serviços',
  },
];

export default async function DashboardPage() {
  const session = await getSession();
  if (!session) {
    redirect('/login');
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-white">Dashboard</h1>
        <p className="mt-1 text-gray-400">
          Bem-vindo, {session.nome} · {session.cnpj || session.codigo}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {dashboardLinks.map((item) => (
          <Link key={item.href} href={item.href} className="block transition-transform hover:scale-[1.02]">
            <Card variant={item.variant} title={item.title}>
              <p className="text-sm text-gray-400">{item.description}</p>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}