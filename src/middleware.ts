import { NextRequest, NextResponse } from 'next/server';
import { jwtVerify } from 'jose';

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET || 'compumaq-relatorios-secret-key-2024');

const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/session', '/api/auth/logout'];

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (
    PUBLIC_PATHS.some(p => pathname.startsWith(p)) ||
    pathname.startsWith('/_next') ||
    pathname.startsWith('/favicon') ||
    pathname.includes('.')
  ) {
    return NextResponse.next();
  }

  const token = request.cookies.get('session')?.value;
  if (!token) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);

    if (pathname.startsWith('/admin') || pathname.startsWith('/api/admin')) {
      if (payload.tipo !== 'admin') {
        if (pathname.startsWith('/api/admin')) {
          return NextResponse.json({ error: 'Acesso negado' }, { status: 403 });
        }

        return NextResponse.redirect(new URL('/', request.url));
      }
    }

    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL('/login', request.url));
  }
}

export const config = {
  matcher: ['/((?!api/auth/login|api/auth/session|api/auth/logout|_next/static|_next/image|favicon.ico|.*\\..*).*)'],
};