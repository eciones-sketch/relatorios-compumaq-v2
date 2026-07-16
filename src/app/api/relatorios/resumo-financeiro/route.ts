import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const FIREBIRD_SERVICE_URL = process.env.FIREBIRD_SERVICE_URL || 'http://localhost:4010';

export async function GET(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const startDate = searchParams.get('startDate');
  const endDate = searchParams.get('endDate');

  if (!startDate || !endDate) {
    return NextResponse.json({ error: 'Informe startDate e endDate' }, { status: 400 });
  }

  try {
    const params = new URLSearchParams({
      startDate,
      endDate,
      fb_host: session.db_config.host,
      fb_port: String(session.db_config.port),
      fb_database: session.db_config.database,
      fb_user: session.db_config.user,
      fb_password: session.db_config.password,
    });

    const res = await fetch(`${FIREBIRD_SERVICE_URL}/resumo-financeiro?${params}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Erro no serviço Firebird' }));
      return NextResponse.json(err, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error('Resumo financeiro error:', error);
    return NextResponse.json({ error: 'Erro ao consultar resumo financeiro' }, { status: 500 });
  }
}