import type {
  IdentityProvider,
  IdentityProviderType,
  Tenant
} from '@prisma/client';
import { cache } from 'react';
import { prisma } from './prisma';

export type TenantWithProviders = Tenant & {
  identityProviders: IdentityProvider[];
};

const DEFAULT_TENANT_SLUG = process.env.DEFAULT_TENANT_SLUG ?? 'demo';
const BASE_DOMAINS = (process.env.TENANT_BASE_DOMAINS ?? '')
  .split(',')
  .map((domain) => domain.trim().toLowerCase())
  .filter(Boolean);

export const parseTenantSlugFromHost = (host?: string | null): string => {
  if (!host) {
    return DEFAULT_TENANT_SLUG;
  }

  const hostname = host.split(':')[0]?.toLowerCase();
  if (!hostname) {
    return DEFAULT_TENANT_SLUG;
  }

  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return DEFAULT_TENANT_SLUG;
  }

  if (BASE_DOMAINS.length) {
    const domainMatch = BASE_DOMAINS.find((domain) =>
      hostname.endsWith(domain)
    );
    if (domainMatch) {
      const suffix = hostname.slice(0, hostname.length - domainMatch.length);
      const trimmedSuffix = suffix.replace(/\.$/, '');
      if (!trimmedSuffix) {
        return DEFAULT_TENANT_SLUG;
      }
      const parts = trimmedSuffix.split('.');
      return parts.at(-1) ?? DEFAULT_TENANT_SLUG;
    }
  }

  const parts = hostname.split('.');
  if (parts.length <= 2) {
    return parts[0] ?? DEFAULT_TENANT_SLUG;
  }

  return parts[0] ?? DEFAULT_TENANT_SLUG;
};

export const getTenantBySlug = cache(
  async (slug: string): Promise<TenantWithProviders | null> => {
    if (!slug) {
      return null;
    }

    return prisma.tenant.findUnique({
      where: { slug },
      include: { identityProviders: true }
    });
  }
);

export const getTenantByRequestHeaders = async (
  headers: Headers
): Promise<TenantWithProviders | null> => {
  const explicitSlug =
    headers.get('x-tenant-slug') ?? headers.get('x-multitenant-slug');
  if (explicitSlug) {
    return getTenantBySlug(explicitSlug);
  }

  const host =
    headers.get('x-forwarded-host') ?? headers.get('host') ?? undefined;
  const slug = parseTenantSlugFromHost(host);
  return getTenantBySlug(slug);
};

export const getTenantIdentityProvider = async (
  tenant: TenantWithProviders,
  type: IdentityProviderType = 'OIDC'
): Promise<IdentityProvider | null> => {
  const cached = tenant.identityProviders.find(
    (provider) => provider.type === type
  );
  if (cached) {
    return cached;
  }

  return prisma.identityProvider.findFirst({
    where: {
      tenantId: tenant.id,
      type
    }
  });
};
