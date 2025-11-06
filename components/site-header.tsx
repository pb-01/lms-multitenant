import Link from 'next/link';
import { auth } from '@/lib/auth';
import { getCurrentTenant } from '@/lib/server-tenant';

export default async function SiteHeader() {
  const [tenant, session] = await Promise.all([
    getCurrentTenant().catch(() => null),
    auth()
  ]);

  return (
    <header className="site-header">
      <div className="site-header__brand">
        <Link href="/">
          <strong>{tenant?.name ?? 'LMS'}</strong>
        </Link>
        <span className="site-header__slug">
          {tenant ? `(${tenant.slug})` : ''}
        </span>
      </div>
      <nav className="site-header__links">
        <Link href="/">Inicio</Link>
        <Link href="/instructor">Instructor</Link>
        <Link href="/admin/tenant">Administración</Link>
      </nav>
      <div className="site-header__auth">
        {session?.user ? (
          <form action="/api/auth/signout" method="post">
            <button type="submit" className="site-header__button">
              Cerrar sesión
            </button>
          </form>
        ) : (
          <Link className="site-header__button" href="/api/auth/signin">
            Iniciar sesión
          </Link>
        )}
      </div>
    </header>
  );
}
