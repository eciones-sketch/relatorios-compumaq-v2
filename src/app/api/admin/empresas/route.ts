import { NextRequest, NextResponse } from 'next/server';
import { ensureAdminApi } from '@/lib/auth';
import { hashPassword } from '@/lib/db';
import { createEmpresaPg, listEmpresasPg, updateEmpresaPg } from '@/lib/postgres';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const { response } = await ensureAdminApi();
  if (response) return response;

  const empresas = await listEmpresasPg();
  return NextResponse.json({ empresas });
}

export async function POST(request: NextRequest) {
  const { response } = await ensureAdminApi();
  if (response) return response;

  try {
    const data = await request.json();
    const { codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password } = data;

    if (!codigo || !nome || !senha) {
      return NextResponse.json({ error: 'Código, nome e senha são obrigatórios' }, { status: 400 });
    }

    await createEmpresaPg({
      codigo,
      nome,
      cnpj: cnpj || null,
      senha: hashPassword(senha),
      fb_host,
      fb_port,
      fb_database,
      fb_user,
      fb_password,
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Create empresa error:', error);
    return NextResponse.json({ error: 'Erro ao criar empresa' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const { response } = await ensureAdminApi();
  if (response) return response;

  try {
    const data = await request.json();
    const { id, codigo, nome, cnpj, senha, fb_host, fb_port, fb_database, fb_user, fb_password, ativa } = data;

    if (!id || !codigo || !nome) {
      return NextResponse.json({ error: 'ID, código e nome são obrigatórios' }, { status: 400 });
    }

    const payload: Parameters<typeof updateEmpresaPg>[1] = {
      codigo,
      nome,
      cnpj: cnpj || null,
      fb_host,
      fb_port,
      fb_database,
      fb_user,
      fb_password,
    };

    if (typeof ativa === 'number') {
      payload.ativa = ativa;
    }

    if (senha) {
      payload.senha = hashPassword(senha);
    }

    const result = await updateEmpresaPg(Number(id), payload);
    if ((result.rowCount || 0) === 0) {
      return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update empresa error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar empresa' }, { status: 500 });
  }
}