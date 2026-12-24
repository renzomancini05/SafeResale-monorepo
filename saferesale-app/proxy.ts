import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { jwtVerify } from 'jose';

// Endpoint pubblici esatti (non ammettono suffissi arbitrari)
const PUBLIC_EXACT_ROUTES = new Set([
  '/api/auth/login',
  '/api/auth/register',
]);

// Prefissi pubblici con controllo sul confine di segmento (es. /api/certificati/pubblico/...)
const PUBLIC_API_PREFIXES = [
  '/api/certificati/pubblico', // RNF-IUT-02 / RS-3.1
];

const secret = new TextEncoder().encode(process.env.JWT_SECRET);

function isPublicApiRoute(pathname: string): boolean {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;

  if (PUBLIC_EXACT_ROUTES.has(normalized)) {
    return true;
  }

  return PUBLIC_API_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (!pathname.startsWith('/api/')) {
    return NextResponse.next();
  }

  if (isPublicApiRoute(pathname)) {
    return NextResponse.next();
  }

  const token = req.cookies.get('saferesale_session')?.value;
  if (!token) {
    return NextResponse.json(
      { error: 'Accesso non autorizzato. Effettua il login per utilizzare questa funzione.' },
      { status: 401 }
    );
  }

  try {
    await jwtVerify(token, secret);
    return NextResponse.next();
  } catch {
    return NextResponse.json(
      { error: 'Sessione scaduta o non valida. Effettua nuovamente il login.' },
      { status: 401 }
    );
  }
}

export const config = {
  matcher: ['/api/:path*'],
};