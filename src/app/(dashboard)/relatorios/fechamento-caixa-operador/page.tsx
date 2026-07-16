'use client';

import { useEffect, useMemo, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { DateInput } from '@/components/ui/DateInput';
import { Select } from '@/components/ui/Select';
import { ReportActions } from '@/components/reports/ReportActions';

interface CashClosingItem extends Record<string, unknown> {
  origem: string;
  categoria: string;
  dataHora: string | null;
  operadorCaixa: string;
  operadorLancamento: string;
  terminal: string;
  clienteCodigo: number | string | null;
  clienteNome: string;
  documento: string;
  formaPagamento: string;
  debito: number;
  credito: number;
  troco: number;
  historico: string;
  saldo: number;
}

interface CashClosingGroup extends Record<string, unknown> {
  categoria: string;
  formaPagamento: string;
  items: CashClosingItem[];
  subtotal: {
    debito: number;
    credito: number;
    troco: number;
    saldo: number;
    lancamentos: number;
  };
}

interface CashClosingOperator extends Record<string, unknown> {
  operador: string;
  grupos: CashClosingGroup[];
  totals: {
    debito: number;
    credito: number;
    troco: number;
    saldo: number;
    lancamentos: number;
  };
}

interface CashClosingResponse {
  operadores: CashClosingOperator[];
  totals: {
    debito: number;
    credito: number;
    troco: number;
    saldo: number;
    lancamentos: number;
    operadores: number;
  };
}

interface SessionResponse {
  authenticated: boolean;
  user?: {
    nome?: string;
    cnpj?: string;
  };
}

interface CashierUser {
  codigo: string;
  nome: string;
}

interface CashierUsersResponse {
  usuarios: CashierUser[];
}

function fmtCurrency(value: unknown) {
  const amount = typeof value === 'number' ? value : Number(value ?? 0);
  return amount.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function fmtDateTime(value: string | null) {
  if (!value) return '-';
  return new Date(value).toLocaleString('pt-BR');
}

function today() {
  return new Date().toISOString().split('T')[0];
}

function firstDay() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

export default function FechamentoCaixaOperadorPage() {
  const [startDate, setStartDate] = useState(firstDay());
  const [endDate, setEndDate] = useState(today());
  const [operador, setOperador] = useState('');
  const [companyName, setCompanyName] = useState('Compumaq');
  const [companyCnpj, setCompanyCnpj] = useState('');
  const [data, setData] = useState<CashClosingOperator[]>([]);
  const [cashierUsers, setCashierUsers] = useState<CashierUser[]>([]);
  const [totals, setTotals] = useState<CashClosingResponse['totals']>({
    debito: 0,
    credito: 0,
    troco: 0,
    saldo: 0,
    lancamentos: 0,
    operadores: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

    fetch('/api/relatorios/usuarios-caixa')
      .then(async (response) => {
        if (!response.ok) {
          throw new Error((await response.json().catch(() => ({}))).error || `Erro ${response.status}`);
        }
        return response.json() as Promise<CashierUsersResponse>;
      })
      .then((response) => {
        setCashierUsers(response.usuarios || []);
      })
      .catch(() => {
        setCashierUsers([]);
      });
  }, []);

  async function fetchData() {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ startDate, endDate });
      if (operador.trim()) {
        params.set('operador', operador.trim());
      }
      const response = await fetch(`/api/relatorios/fechamento-caixa-operador?${params.toString()}`);
      if (!response.ok) {
        throw new Error((await response.json().catch(() => ({}))).error || `Erro ${response.status}`);
      }
      const json: CashClosingResponse = await response.json();
      setData(json.operadores || []);
      setTotals(json.totals || {
        debito: 0,
        credito: 0,
        troco: 0,
        saldo: 0,
        lancamentos: 0,
        operadores: 0,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar relatório');
    } finally {
      setLoading(false);
    }
  }

  const periodLabel = useMemo(() => {
    const start = new Date(`${startDate}T00:00:00`).toLocaleDateString('pt-BR');
    const end = new Date(`${endDate}T00:00:00`).toLocaleDateString('pt-BR');
    const operadorNome = cashierUsers.find((item) => item.codigo === operador)?.nome || operador.trim();
    return `${start} até ${end}${operadorNome ? ` • Operador: ${operadorNome}` : ''}`;
  }, [cashierUsers, endDate, operador, startDate]);

  const cashierOptions = useMemo(
    () => cashierUsers.map((item) => ({ value: item.codigo, label: `${item.nome} (${item.codigo})` })),
    [cashierUsers]
  );

  const sections = useMemo(() => {
    const reportSections: {
      title: string;
      columns: { key: string; label: string; align?: 'left' | 'center' | 'right'; format?: (value: unknown) => string }[];
      rows: Record<string, unknown>[];
    }[] = [];

    data.forEach((operatorGroup) => {
      operatorGroup.grupos.forEach((group) => {
        reportSections.push({
          title: `${operatorGroup.operador} • ${group.categoria} • ${group.formaPagamento}`,
          columns: [
            { key: 'dataHora', label: 'Data/Hora', format: (value) => fmtDateTime(value as string | null) },
            { key: 'documento', label: 'Documento' },
            { key: 'clienteNome', label: 'Cliente' },
            { key: 'historico', label: 'Histórico' },
            { key: 'terminal', label: 'Terminal' },
            { key: 'operadorLancamento', label: 'Operador Lanç.' },
            { key: 'debito', label: 'Débito', align: 'right', format: (value) => fmtCurrency(value) },
            { key: 'credito', label: 'Crédito', align: 'right', format: (value) => fmtCurrency(value) },
            { key: 'troco', label: 'Troco', align: 'right', format: (value) => fmtCurrency(value) },
            { key: 'saldo', label: 'Saldo', align: 'right', format: (value) => fmtCurrency(value) },
          ],
          rows: [
            ...group.items.map((item) => ({ ...item })) as Record<string, unknown>[],
            {
              dataHora: '',
              documento: '',
              clienteNome: '',
              historico: 'Subtotal',
              terminal: '',
              operadorLancamento: '',
              debito: group.subtotal.debito,
              credito: group.subtotal.credito,
              troco: group.subtotal.troco,
              saldo: group.subtotal.saldo,
            },
          ],
        });
      });
    });

    return reportSections;
  }, [data]);

  return (
    <div>
      <h1 className="mb-2 text-2xl font-semibold text-white">Fechamento de Caixa por Período e Operador</h1>
      <p className="text-sm font-medium text-gray-300">
        Empresa: {companyName}{companyCnpj ? ` • CNPJ: ${companyCnpj}` : ''}
      </p>
      <p className="mb-6 text-sm text-gray-400">
        Relatório agrupado por operador de caixa, categoria e forma de pagamento, seguindo o modelo detalhado.
      </p>

      <div className="mb-6 flex flex-col gap-3 xl:flex-row xl:items-end">
        <DateInput label="Data inicial" value={startDate} onChange={(event) => setStartDate(event.target.value)} />
        <DateInput label="Data final" value={endDate} onChange={(event) => setEndDate(event.target.value)} />
        <Select
          label="Operador de caixa"
          value={operador}
          onChange={(event) => setOperador(event.target.value)}
          options={cashierOptions}
          placeholder="Todos os operadores"
        />
        <div className="flex items-end gap-3">
          <Button onClick={fetchData} loading={loading}>Consultar</Button>
        </div>
      </div>

      <div className="mb-6">
        <ReportActions
          disabled={loading || sections.length === 0}
          companyName={companyName}
          reportTitle="Fechamento de Caixa por Período e Operador"
          periodLabel={periodLabel}
          fileName="fechamento-caixa-operador"
          whatsappMessage={`Segue o relatório de fechamento de caixa por operador (${periodLabel}).`}
          sections={sections}
        />
      </div>

      {error && <div className="mb-4 rounded-lg border border-red-800 bg-red-900/30 p-3 text-sm text-red-400">{error}</div>}

      <div className="mb-6 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <Card variant="info"><p className="text-sm text-gray-400">Operadores</p><p className="mt-1 text-xl font-semibold text-white">{totals.operadores}</p></Card>
        <Card variant="default"><p className="text-sm text-gray-400">Lançamentos</p><p className="mt-1 text-xl font-semibold text-white">{totals.lancamentos}</p></Card>
        <Card variant="danger"><p className="text-sm text-gray-400">Débito</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.debito)}</p></Card>
        <Card variant="success"><p className="text-sm text-gray-400">Crédito</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.credito)}</p></Card>
        <Card variant="warning"><p className="text-sm text-gray-400">Saldo</p><p className="mt-1 text-xl font-semibold text-white">{fmtCurrency(totals.saldo)}</p></Card>
      </div>

      <div className="space-y-6">
        {!loading && data.length === 0 && (
          <Card>
            <p className="text-sm text-gray-400">Clique em Consultar para listar o fechamento de caixa por operador.</p>
          </Card>
        )}

        {data.map((operatorGroup) => (
          <Card key={operatorGroup.operador} title={`Operador: ${operatorGroup.operador}`}>
            <div className="mb-4 grid gap-3 md:grid-cols-4">
              <div className="rounded-lg bg-gray-800 px-4 py-3 text-sm text-gray-200">Débito: <span className="font-semibold">{fmtCurrency(operatorGroup.totals.debito)}</span></div>
              <div className="rounded-lg bg-gray-800 px-4 py-3 text-sm text-gray-200">Crédito: <span className="font-semibold">{fmtCurrency(operatorGroup.totals.credito)}</span></div>
              <div className="rounded-lg bg-gray-800 px-4 py-3 text-sm text-gray-200">Troco: <span className="font-semibold">{fmtCurrency(operatorGroup.totals.troco)}</span></div>
              <div className="rounded-lg bg-gray-800 px-4 py-3 text-sm text-gray-200">Saldo: <span className="font-semibold">{fmtCurrency(operatorGroup.totals.saldo)}</span></div>
            </div>

            <div className="space-y-6">
              {operatorGroup.grupos.map((group) => (
                <div key={`${operatorGroup.operador}-${group.categoria}-${group.formaPagamento}`} className="rounded-xl border border-gray-800">
                  <div className="flex flex-col gap-2 border-b border-gray-800 bg-gray-900/70 px-4 py-3 md:flex-row md:items-center md:justify-between">
                    <div>
                      <h3 className="text-base font-semibold text-white">{group.categoria}</h3>
                      <p className="text-sm text-gray-400">Forma de pagamento: {group.formaPagamento}</p>
                    </div>
                    <div className="text-sm text-gray-300">
                      Subtotal: <span className="font-semibold text-white">{fmtCurrency(group.subtotal.saldo)}</span>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full text-sm">
                      <thead>
                        <tr className="bg-gray-800 text-xs uppercase text-gray-400">
                          <th className="px-3 py-2 text-left">Data/Hora</th>
                          <th className="px-3 py-2 text-left">Documento</th>
                          <th className="px-3 py-2 text-left">Cliente</th>
                          <th className="px-3 py-2 text-left">Histórico</th>
                          <th className="px-3 py-2 text-left">Terminal</th>
                          <th className="px-3 py-2 text-left">Operador Lanç.</th>
                          <th className="px-3 py-2 text-right">Débito</th>
                          <th className="px-3 py-2 text-right">Crédito</th>
                          <th className="px-3 py-2 text-right">Troco</th>
                          <th className="px-3 py-2 text-right">Saldo</th>
                        </tr>
                      </thead>
                      <tbody>
                      {group.items.map((item, index) => (
                          <tr key={`${String(item.documento ?? 'sem-doc')}-${index}`} className="border-b border-gray-800 text-gray-300">
                            <td className="px-3 py-2">{fmtDateTime(item.dataHora)}</td>
                            <td className="px-3 py-2">{item.documento || '-'}</td>
                            <td className="px-3 py-2">{item.clienteNome || '-'}</td>
                            <td className="px-3 py-2">{item.historico || '-'}</td>
                            <td className="px-3 py-2">{item.terminal || '-'}</td>
                            <td className="px-3 py-2">{item.operadorLancamento || '-'}</td>
                            <td className="px-3 py-2 text-right">{fmtCurrency(item.debito)}</td>
                            <td className="px-3 py-2 text-right">{fmtCurrency(item.credito)}</td>
                            <td className="px-3 py-2 text-right">{fmtCurrency(item.troco)}</td>
                            <td className="px-3 py-2 text-right">{fmtCurrency(item.saldo)}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-gray-900/70 font-semibold text-white">
                          <td colSpan={6} className="px-3 py-2 text-right">Subtotal</td>
                          <td className="px-3 py-2 text-right">{fmtCurrency(group.subtotal.debito)}</td>
                          <td className="px-3 py-2 text-right">{fmtCurrency(group.subtotal.credito)}</td>
                          <td className="px-3 py-2 text-right">{fmtCurrency(group.subtotal.troco)}</td>
                          <td className="px-3 py-2 text-right">{fmtCurrency(group.subtotal.saldo)}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}