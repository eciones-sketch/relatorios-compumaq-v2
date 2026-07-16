import { getSession } from '@/lib/auth';
import { NextRequest, NextResponse } from 'next/server';

const FIREBIRD_SERVICE_URL = process.env.FIREBIRD_SERVICE_URL || 'http://localhost:4010';

export async function proxyToFirebird(request: NextRequest, endpoint: string) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const params = new URLSearchParams(searchParams);

  params.set('fb_host', session.db_config.host);
  params.set('fb_port', String(session.db_config.port));
  params.set('fb_database', session.db_config.database);
  params.set('fb_user', session.db_config.user);
  params.set('fb_password', session.db_config.password);

  try {
    const res = await fetch(`${FIREBIRD_SERVICE_URL}/${endpoint}?${params}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Erro no serviço Firebird' }));
      return NextResponse.json(err, { status: res.status });
    }
    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error(`Firebird proxy error (${endpoint}):`, error);
    return NextResponse.json({ error: `Erro ao consultar ${endpoint}` }, { status: 500 });
  }
}