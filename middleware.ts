import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';

type Role =
  | 'PROVIDER_ADMIN'
  | 'ORG_ADMIN'
  | 'INSTRUCTOR'
  | 'STUDENT'
  | undefined;

const roleRank: Record<Exclude<Role, undefined>, number> = {
  PROVIDER_ADMIN: 3,
  ORG_ADMIN: 2,
  INSTRUCTOR: 1,
  STUDENT: 0
};

const hasAccess = (
  role: Role,
  minimum: Exclude<Role, undefined>
) => {
  if (!role) return false;
  return roleRank[role] >= roleRank[minimum];
};

export default async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (!pathname.startsWith('/provider') && !pathname.startsWith('/admin') && !pathname.startsWith('/instructor')) {
    return NextResponse.next();
  }

  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  if (!token) {
    const signInUrl = new URL('/api/auth/signin', request.nextUrl.origin);
    signInUrl.searchParams.set('callbackUrl', request.nextUrl.href);
    return NextResponse.redirect(signInUrl);
  }

  const role = token.tenantRole as Role;

  if (pathname.startsWith('/provider') && !hasAccess(role, 'PROVIDER_ADMIN')) {
    return NextResponse.redirect(new URL('/', request.nextUrl.origin));
  }

  if (pathname.startsWith('/admin') && !hasAccess(role, 'ORG_ADMIN')) {
    return NextResponse.redirect(new URL('/', request.nextUrl.origin));
  }

  if (pathname.startsWith('/instructor') && !hasAccess(role, 'INSTRUCTOR')) {
    return NextResponse.redirect(new URL('/', request.nextUrl.origin));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/provider/:path*', '/admin/:path*', '/instructor/:path*']
};
