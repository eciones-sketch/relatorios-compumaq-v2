import { NextRequest, NextResponse } from 'next/server';
import { ensureAdminApi } from '@/lib/auth';
import {
  hashPassword,
} from '@/lib/db';
import {
  createAdminUsuarioPg,
  deleteAdminUsuarioPg,
  findAdminUsuarioByIdPg,
  findAdminUsuarioByNomePg,
  listAdminUsuariosPg,
  updateAdminUsuarioPg,
} from '@/lib/postgres';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function ensureAdmin() {
  const { response } = await ensureAdminApi();
  return response;
}

export async function GET() {
  const denied = await ensureAdmin();
  if (denied) return denied;

  const usuarios = await listAdminUsuariosPg();
  return NextResponse.json({ usuarios });
}

export async function POST(request: NextRequest) {
  const denied = await ensureAdmin();
  if (denied) return denied;

  try {
    const data = await request.json();
    const nome = String(data.nome || '').trim();
    const usuario = String(data.usuario || '').trim();
    const senha = String(data.senha || '');

    if (!nome || !usuario || !senha) {
      return NextResponse.json({ error: 'Nome, usuário e senha são obrigatórios' }, { status: 400 });
    }

    if (await findAdminUsuarioByNomePg(usuario)) {
      return NextResponse.json({ error: 'Já existe um usuário admin com esse nome' }, { status: 409 });
    }

    await createAdminUsuarioPg({
      nome,
      usuario,
      senha_hash: hashPassword(senha),
      tipo: 'admin',
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Create admin user error:', error);
    return NextResponse.json({ error: 'Erro ao criar usuário' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const denied = await ensureAdmin();
  if (denied) return denied;

  try {
    const data = await request.json();
    const id = Number(data.id);
    const nome = String(data.nome || '').trim();
    const usuario = String(data.usuario || '').trim();
    const senha = String(data.senha || '');

    if (!id || !nome || !usuario) {
      return NextResponse.json({ error: 'ID, nome e usuário são obrigatórios' }, { status: 400 });
    }

    const usuarioAtual = await findAdminUsuarioByIdPg(id);
    if (!usuarioAtual) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
    }

    const existente = await findAdminUsuarioByNomePg(usuario);
    if (existente && Number(existente.id) !== id) {
      return NextResponse.json({ error: 'Já existe um usuário admin com esse nome' }, { status: 409 });
    }

    const payload: Partial<{ nome: string; usuario: string; senha_hash: string; tipo: 'admin' }> = {
      nome,
      usuario,
      tipo: 'admin',
    };

    if (senha) {
      payload.senha_hash = hashPassword(senha);
    }

    await updateAdminUsuarioPg(id, payload);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Update admin user error:', error);
    return NextResponse.json({ error: 'Erro ao atualizar usuário' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await ensureAdmin();
  if (denied) return denied;

  try {
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id'));

    if (!id) {
      return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 });
    }

    const usuario = await findAdminUsuarioByIdPg(id);
    if (!usuario) {
      return NextResponse.json({ error: 'Usuário não encontrado' }, { status: 404 });
    }

    await deleteAdminUsuarioPg(id);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete admin user error:', error);
    return NextResponse.json({ error: 'Erro ao excluir usuário' }, { status: 500 });
  }
}