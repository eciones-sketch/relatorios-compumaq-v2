import { NextRequest, NextResponse } from 'next/server';
import { ensureAdminApi } from '@/lib/auth';
import { findEmpresaByIdPg } from '@/lib/postgres';
import * as XLSX from 'xlsx';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const REQUIRED_HEADERS = ['NCM', 'CEST'];

function normalizeHeader(value: unknown) {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_ ]+/g, '')
    .replace(/\s+/g, '_');
}

function parseWorksheet(fileBuffer: Buffer) {
  const workbook = XLSX.read(fileBuffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) {
    throw new Error('Planilha sem abas.');
  }

  const worksheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
    defval: '',
    raw: false,
  });

  if (!rows.length) {
    throw new Error('Planilha sem dados.');
  }

  const normalizedRows = rows.map((row) => {
    const normalized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[normalizeHeader(key)] = value;
    }
    return normalized;
  });

  const normalizedHeaders = Object.keys(normalizedRows[0] || {});
  if (!normalizedHeaders.includes('CEST')) {
    const fallbackCestHeader = normalizedHeaders.find((header) => header.startsWith('__EMPTY'));
    if (fallbackCestHeader) {
      for (const row of normalizedRows) {
        if (!row.CEST && row[fallbackCestHeader]) {
          row.CEST = row[fallbackCestHeader];
        }
      }
      if (normalizedRows.some((row) => String(row.CEST ?? '').trim() !== '')) {
        normalizedHeaders.push('CEST');
      }
    }
  }

  return {
    rows: normalizedRows,
    originalHeaders: Object.keys(rows[0] || {}),
    normalizedHeaders,
    sheetName,
  };
}

function buildFirebirdParams(dbConfig: { host: string; port: number; database: string; user: string; password: string }) {
  const params = new URLSearchParams();
  params.set('fb_host', dbConfig.host);
  params.set('fb_port', String(dbConfig.port));
  params.set('fb_database', dbConfig.database);
  params.set('fb_user', dbConfig.user);
  params.set('fb_password', dbConfig.password);
  return params;
}

export async function GET() {
  const { response } = await ensureAdminApi();
  if (response) return response;

  return NextResponse.json({
    requiredHeaders: REQUIRED_HEADERS,
    acceptedHeaders: [
      'NCM',
      'CEST',
      'IBSCBS_CST',
      'IBSCBS_CCLASSTRIB',
      'IBS_PIBSUF',
      'IBS_PREDALIQ',
      'CBS_PCBS',
      'IBS_PALIQEFET',
      'CBS_PALIQEFET',
      'CBS_PREDALIQ',
    ],
  });
}

export async function POST(request: NextRequest) {
  const { response } = await ensureAdminApi();
  if (response) return response;

  try {
    const formData = await request.formData();
    const empresaIdRaw = String(formData.get('empresaId') || '').trim();
    const file = formData.get('file');

    if (!empresaIdRaw) {
      return NextResponse.json({ error: 'Empresa é obrigatória.' }, { status: 400 });
    }

    if (!(file instanceof File)) {
      return NextResponse.json({ error: 'Arquivo Excel é obrigatório.' }, { status: 400 });
    }

    const empresaId = Number(empresaIdRaw);
    if (!Number.isFinite(empresaId) || empresaId <= 0) {
      return NextResponse.json({ error: 'Empresa inválida.' }, { status: 400 });
    }

    const empresa = await findEmpresaByIdPg(empresaId);
    if (!empresa) {
      return NextResponse.json({ error: 'Empresa não encontrada ou inativa.' }, { status: 404 });
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const { rows, normalizedHeaders, originalHeaders, sheetName } = parseWorksheet(fileBuffer);

    const missingHeaders = REQUIRED_HEADERS.filter((header) => !normalizedHeaders.includes(header));
    if (missingHeaders.length > 0) {
      return NextResponse.json(
        {
          error: `Colunas obrigatórias ausentes: ${missingHeaders.join(', ')}`,
          missingHeaders,
          headers: originalHeaders,
          normalizedHeaders,
        },
        { status: 400 }
      );
    }

    const dbConfig = {
      host: String(empresa.fb_host || ''),
      port: Number(empresa.fb_port || 0),
      database: String(empresa.fb_database || ''),
      user: String(empresa.fb_user || ''),
      password: String(empresa.fb_password || ''),
    };

    if (!dbConfig.host || !dbConfig.port || !dbConfig.database || !dbConfig.user) {
      return NextResponse.json(
        { error: 'Configuração de conexão Firebird da empresa está incompleta.' },
        { status: 400 }
      );
    }

    const params = buildFirebirdParams(dbConfig);
    const firebirdServiceUrl = process.env.FIREBIRD_SERVICE_URL || 'http://localhost:4010';
    const firebirdResponse = await fetch(`${firebirdServiceUrl}/produtos-ibs-cbs/atualizar?${params.toString()}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rows }),
    });

    const payload = await firebirdResponse.json().catch(() => ({ error: 'Erro ao atualizar produtos no Firebird.' }));
    if (!firebirdResponse.ok) {
      return NextResponse.json(payload, { status: firebirdResponse.status });
    }

    return NextResponse.json({
      success: true,
      empresa: {
        id: empresa.id,
        codigo: empresa.codigo,
        nome: empresa.nome,
      },
      sheetName,
      headers: normalizedHeaders,
      result: payload,
    });
  } catch (error) {
    console.error('Atualizar IBS/CBS error:', error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erro ao processar atualização IBS/CBS.' },
      { status: 500 }
    );
  }
}