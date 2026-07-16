import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { redirect } from 'next/navigation';
import { NextResponse } from 'next/server';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || 'compumaq-relatorios-secret-key-2024');

export interface Session {
  id: number;
  tipo: 'empresa' | 'admin';
  codigo: string;
  nome: string;
  cnpj?: string;
  db_config: {
    host: string;
    port: number;
    database: string;
    user: string;
    password: string;
  };
}

export async function createSession(session: Session): Promise<string> {
  const token = await new SignJWT({ ...session })
    .setProtectedHeader({ alg: 'HS256' })
    .setExpirationTime('8h')
    .setIssuedAt()
    .sign(JWT_SECRET);

  const cookieStore = await cookies();
  cookieStore.set('session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 60 * 60 * 8,
    path: '/',
  });

  return token;
}

export async function getSession(): Promise<Session | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('session')?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    return payload as unknown as Session;
  } catch {
    return null;
  }
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete('session');
}

export function isAdminSession(session: Session | null): session is Session {
  return session?.tipo === 'admin';
}

export async function requireAdminSession(): Promise<Session> {
  const session = await getSession();
  if (!isAdminSession(session)) {
    redirect('/');
  }

  return session;
}

export async function ensureAdminApi() {
  const session = await getSession();
  if (!isAdminSession(session)) {
    return {
      session: null,
      response: NextResponse.json({ error: 'Acesso negado' }, { status: 403 }),
    };
  }

  return {
    session,
    response: null,
  };
}