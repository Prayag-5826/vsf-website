import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const hostname = request.headers.get('host') || '';
  const { pathname } = request.nextUrl;
  const isAdminSubdomain = hostname.startsWith('admin.');

  // 1. Resolve Effective Admin Path (Accounts for subdomain rewrite)
  // On admin.vidhyasecurityforce.in, '/' routes to '/admin'
  let effectivePath = pathname;
  if (isAdminSubdomain && !pathname.startsWith('/admin')) {
    effectivePath = pathname === '/' ? '/admin' : `/admin${pathname}`;
  }

  const isAccessingAdmin = effectivePath.startsWith('/admin');
  const isLoginPage = pathname === '/login' || effectivePath === '/admin/login';

  // 2. Initialize Response with Subdomain Rewrite (if applicable)
  let response = NextResponse.next({ request });

  if (isAdminSubdomain) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname = effectivePath;
    response = NextResponse.rewrite(rewriteUrl);
  }

  // 3. Ask the database who owns this session token. A cookie merely existing proves nothing.
  const token = request.cookies.get('vsf_universal_token')?.value;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let hasValidSession = false;

  if ((isAccessingAdmin || isLoginPage) && token && supabaseUrl && anonKey) {
    try {
      const res = await fetch(`${supabaseUrl}/rest/v1/rpc/app_me`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          'x-session-token': token,
          'Content-Type': 'application/json',
        },
        body: '{}',
        cache: 'no-store',
      });
      hasValidSession = res.ok && Boolean((await res.json())?.id);
    } catch (error) {
      console.error('Middleware session check failed:', error);
    }
  }

  // 5. Unauthenticated User Accessing Admin Area -> Redirect to /login
  if (isAccessingAdmin && !hasValidSession) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/login';
    redirectUrl.searchParams.set('redirect', request.nextUrl.href);

    // If already on admin subdomain, send to root domain login or keep local
    if (isAdminSubdomain) {
      redirectUrl.host = hostname.replace(/^admin\./, '');
    }

    return NextResponse.redirect(redirectUrl);
  }

  // 6. Authenticated User Accessing Login Page -> Redirect to Admin
  if (isLoginPage && hasValidSession) {
    const redirectParam = request.nextUrl.searchParams.get('redirect');
    // Compare the exact origin: startsWith would also accept look-alike domains
    const allowed = ['https://field.vidhyasecurityforce.in'];
    if (process.env.NODE_ENV !== 'production') allowed.push('http://localhost:5173');
    if (redirectParam && URL.canParse(redirectParam) && allowed.includes(new URL(redirectParam).origin)) {
      return NextResponse.redirect(new URL(redirectParam));
    }

    const redirectUrl = request.nextUrl.clone();
    if (isAdminSubdomain) {
      redirectUrl.pathname = '/';
    } else {
      redirectUrl.pathname = '/admin';
    }
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  // Matches all routes except static assets, media, and public metadata
  matcher: [
    '/((?!api/|_next/static/|_next/image|assets/|favicon.ico|sitemap.xml|robots.txt|push-sw.js|badge-96.png|site.webmanifest|icon-192.png|icon-512.png|icon-maskable-512.png|apple-touch-icon.png|favicon-16x16.png|favicon-32x32.png).*)',
  ],
};
