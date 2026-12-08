import { createServerClient } from '@supabase/ssr';
import { NextResponse } from 'next/server';
import {
  getSupabaseConfig,
  getSupabaseCookieOptions,
  isSupabaseConfigured,
} from './lib/supabase/config';

export async function proxy(request) {
  let supabaseResponse = NextResponse.next({ request });
  const pathname = request.nextUrl.pathname;
  const isProtected = pathname.startsWith('/trips');

  if (!isSupabaseConfigured()) {
    if (isProtected) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = '/login';
      loginUrl.search = '';
      loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
      return NextResponse.redirect(loginUrl);
    }
    return supabaseResponse;
  }

  const { url, anonKey } = getSupabaseConfig();
  const forwardedProto = request.headers.get('x-forwarded-proto') || '';
  const isHttps =
    forwardedProto.split(',')[0].trim() === 'https' ||
    request.nextUrl.protocol === 'https:';

  const supabase = createServerClient(url, anonKey, {
    cookieOptions: getSupabaseCookieOptions(isHttps),
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Refresh auth session if expired
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = '/login';
    loginUrl.search = '';
    loginUrl.searchParams.set('next', `${pathname}${request.nextUrl.search}`);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname === '/login' && user) {
    const tripsUrl = request.nextUrl.clone();
    tripsUrl.pathname = '/trips';
    tripsUrl.search = '';
    return NextResponse.redirect(tripsUrl);
  }

  return supabaseResponse;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)'],
};
