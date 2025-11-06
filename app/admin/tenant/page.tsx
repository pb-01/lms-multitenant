import { TenantRole } from '@prisma/client';
import { revalidatePath } from 'next/cache';
import { requireRole } from '@/lib/auth/permissions';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/server-tenant';

const updateBranding = async (formData: FormData) => {
  'use server';
  const session = await requireRole([
    TenantRole.ORG_ADMIN,
    TenantRole.PROVIDER_ADMIN
  ]);

  const primaryColor = formData.get('primaryColor')?.toString() ?? '#2563eb';
  const secondaryColor =
    formData.get('secondaryColor')?.toString() ?? '#1e293b';
  const logoUrl = formData.get('logoUrl')?.toString() ?? '';

  await prisma.tenant.update({
    where: { id: session.user.tenantId },
    data: {
      brandingJson: {
        primaryColor,
        secondaryColor,
        logoUrl
      }
    }
  });

  revalidatePath('/admin/tenant');
};

const updateIdentityProvider = async (formData: FormData) => {
  'use server';
  const session = await requireRole([
    TenantRole.ORG_ADMIN,
    TenantRole.PROVIDER_ADMIN
  ]);

  const tenantId = session.user.tenantId;
  const authority = formData.get('authority')?.toString() ?? '';
  const clientId = formData.get('clientId')?.toString() ?? '';
  const clientSecret = formData.get('clientSecret')?.toString() ?? '';
  const redirectUri = formData.get('redirectUri')?.toString() ?? '';

  await prisma.identityProvider.upsert({
    where: {
      tenantId_type: {
        tenantId,
        type: 'OIDC'
      }
    },
    update: {
      authority,
      clientId,
      clientSecret,
      redirectUri
    },
    create: {
      tenantId,
      type: 'OIDC',
      authority,
      clientId,
      clientSecret,
      redirectUri
    }
  });

  revalidatePath('/admin/tenant');
};

export default async function TenantAdminPage() {
  await requireRole([TenantRole.ORG_ADMIN, TenantRole.PROVIDER_ADMIN]);
  const tenant = await getCurrentTenant();
  const identityProvider = await prisma.identityProvider.findFirst({
    where: {
      tenantId: tenant.id,
      type: 'OIDC'
    }
  });

  const branding = (tenant.brandingJson as Record<string, string>) ?? {};

  return (
    <section>
      <h1>Administración del Tenant</h1>
      <p className="muted-text">
        Configura la experiencia de marca y el proveedor de identidad para este
        tenant.
      </p>

      <section style={{ marginTop: '2rem' }}>
        <h2>Branding</h2>
        <form action={updateBranding}>
          <label htmlFor="primaryColor">
            Color primario
            <input
              id="primaryColor"
              name="primaryColor"
              defaultValue={branding.primaryColor ?? '#2563eb'}
            />
          </label>
          <label htmlFor="secondaryColor">
            Color secundario
            <input
              id="secondaryColor"
              name="secondaryColor"
              defaultValue={branding.secondaryColor ?? '#1e293b'}
            />
          </label>
          <label htmlFor="logoUrl">
            URL del logo
            <input
              id="logoUrl"
              name="logoUrl"
              defaultValue={branding.logoUrl ?? ''}
              placeholder="https://..."
            />
          </label>
          <button className="site-header__button" type="submit">
            Guardar branding
          </button>
        </form>
      </section>

      <section style={{ marginTop: '2rem' }}>
        <h2>Microsoft Entra ID</h2>
        <form action={updateIdentityProvider}>
          <label htmlFor="authority">
            Well-known authority
            <input
              id="authority"
              name="authority"
              required
              defaultValue={
                identityProvider?.authority ??
                'https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration'
              }
            />
          </label>
          <label htmlFor="clientId">
            Client ID
            <input
              id="clientId"
              name="clientId"
              required
              defaultValue={identityProvider?.clientId ?? ''}
            />
          </label>
          <label htmlFor="clientSecret">
            Client Secret
            <input
              id="clientSecret"
              name="clientSecret"
              required
              defaultValue={identityProvider?.clientSecret ?? ''}
            />
          </label>
          <label htmlFor="redirectUri">
            Redirect URI
            <input
              id="redirectUri"
              name="redirectUri"
              required
              defaultValue={
                identityProvider?.redirectUri ??
                'https://tenant.mi-lms.com/api/auth/callback/entra'
              }
            />
          </label>
          <button className="site-header__button" type="submit">
            Guardar SSO
          </button>
        </form>
      </section>
    </section>
  );
}
