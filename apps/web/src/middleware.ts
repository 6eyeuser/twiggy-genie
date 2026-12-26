import { NextResponse, type NextRequest } from 'next/server';

const SESSION_COOKIE = 'twiggy_session';

// Routes that need a login session. Public: /, /login, /signup, /styleguide, static files.
const PRIVATE_PREFIXES = ['/discover', '/restaurants', '/cart', '/orders', '/chat', '/profile', '/tokens'];
const AUTH_PAGES = ['/login', '/signup'];

/** Cookie-presence gate: no flicker and no client-side auth race. The API still validates every token. */
export function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const hasCookie = Boolean(req.cookies.get(SESSION_COOKIE)?.value);
  if (!hasCookie && PRIVATE_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = pathname === '/discover' ? '' : `?next=${encodeURIComponent(pathname)}`;
    return NextResponse.redirect(url);
  }
  if (hasCookie && AUTH_PAGES.includes(pathname)) {
    const url = req.nextUrl.clone();
    url.pathname = '/discover';
    url.search = '';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/discover/:path*', '/restaurants/:path*', '/cart/:path*', '/orders/:path*', '/chat/:path*', '/profile/:path*', '/tokens/:path*', '/login', '/signup'],
};
