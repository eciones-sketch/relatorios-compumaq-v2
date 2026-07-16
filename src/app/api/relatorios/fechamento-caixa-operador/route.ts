import { NextRequest } from 'next/server';
import { proxyToFirebird } from '@/lib/firebird-proxy';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  return proxyToFirebird(request, 'fechamento-caixa-operador');
}