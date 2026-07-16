import { NextRequest, NextResponse } from 'next/server';
import { verifyPassword } from '@/lib/db';
import {
  findAdminUsuarioByLoginPg,
  findEmpresaByCnpjPg,
  findEmpresaByCodigoPg,
  findEmpresaByIdPg,
} from '@/lib/postgres';
import { createSession } from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const { codigo, codigo_empresa, cnpj, usuario, senha } = await request.json();
    const companyCode = typeof codigo_empresa === 'string' ? codigo_empresa : typeof codigo === 'string' ? codigo : null;
    const companyCnpj = typeof cnpj === 'string' ? cnpj : null;
    const username = typeof usuario === 'string' ? usuario : null;

    if (!senha || (!companyCode && !companyCnpj && !username)) {
      return NextResponse.json({ error: 'Credenciais obrigatórias' }, { status: 400 });
    }

    if (companyCnpj || companyCode) {
      const empresa = companyCnpj ? await findEmpresaByCnpjPg(companyCnpj) : await findEmpresaByCodigoPg(companyCode as string);
      if (!empresa) {
        return NextResponse.json({ error: 'Empresa não encontrada' }, { status: 401 });
      }

      if (!empresa.senha || !verifyPassword(empresa.senha as string, senha)) {
        return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
      }

      await createSession({
        id: empresa.id as number,
        tipo: 'empresa',
        codigo: empresa.codigo as string,
        nome: empresa.nome as string,
        cnpj: empresa.cnpj as string,
        db_config: {
          host: empresa.fb_host as string,
          port: empresa.fb_port as number,
          database: empresa.fb_database as string,
          user: empresa.fb_user as string,
          password: empresa.fb_password as string,
        },
      });

      return NextResponse.json({
        success: true,
        user: {
          nome: empresa.nome,
          tipo: 'empresa',
          codigo: empresa.codigo,
        },
      });
    }

    if (!username) {
      return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
    }

    const usuarioAdmin = await findAdminUsuarioByLoginPg(username);
    if (!usuarioAdmin || usuarioAdmin.tipo !== 'admin' || !verifyPassword(usuarioAdmin.senha_hash as string, senha)) {
      return NextResponse.json({ error: 'Credenciais inválidas' }, { status: 401 });
    }

    const empresa = await findEmpresaByIdPg(Number(usuarioAdmin.empresa_id));
    if (!empresa) {
      return NextResponse.json({ error: 'Empresa do administrador não encontrada' }, { status: 401 });
    }

    await createSession({
      id: usuarioAdmin.id as number,
      tipo: usuarioAdmin.tipo as 'empresa' | 'admin',
      codigo: empresa.codigo as string,
      nome: empresa.nome as string,
      cnpj: empresa.cnpj as string,
      db_config: {
        host: empresa.fb_host as string,
        port: empresa.fb_port as number,
        database: empresa.fb_database as string,
        user: empresa.fb_user as string,
        password: empresa.fb_password as string,
      },
    });

    return NextResponse.json({
      success: true,
      user: {
        nome: empresa.nome,
        tipo: usuarioAdmin.tipo,
        codigo: empresa.codigo,
      },
    });
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 });
  }
}