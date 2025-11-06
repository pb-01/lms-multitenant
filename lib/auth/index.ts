import {
  IdentityProviderType,
  TenantRole,
  type User
} from '@prisma/client';
import NextAuth from 'next-auth';
import type { NextAuthConfig } from 'next-auth';
import OIDC from 'next-auth/providers/oidc';
import { prisma } from '../prisma';
import {
  getTenantByRequestHeaders,
  getTenantIdentityProvider
} from '../tenant';

type ProfileClaims = Record<string, unknown> | undefined;

const resolveTenantRoleFromProfile = (
  profile: ProfileClaims
): TenantRole => {
  if (!profile) {
    return TenantRole.STUDENT;
  }

  const rawRoles = profile.roles ?? profile.role ?? profile.groups;
  const groups: string[] =
    typeof rawRoles === 'string'
      ? rawRoles.split(/[;,]/).map((role) => role.trim())
      : Array.isArray(rawRoles)
        ? rawRoles.map((role) => String(role).trim())
        : [];

  const normalized = groups.map((value) => value.toUpperCase());

  if (normalized.includes('PROVIDER_ADMIN')) {
    return TenantRole.PROVIDER_ADMIN;
  }
  if (normalized.includes('ORG_ADMIN')) {
    return TenantRole.ORG_ADMIN;
  }
  if (normalized.includes('INSTRUCTOR')) {
    return TenantRole.INSTRUCTOR;
  }

  return TenantRole.STUDENT;
};

const buildConfig = async (request: Request): Promise<NextAuthConfig> => {
  const tenant = await getTenantByRequestHeaders(request.headers);
  if (!tenant) {
    throw new Error('No tenant resolved for request host.');
  }

  const identityProvider = await getTenantIdentityProvider(
    tenant,
    IdentityProviderType.OIDC
  );

  if (!identityProvider) {
    throw new Error(
      `Tenant "${tenant.slug}" does not have an OIDC identity provider configured.`
    );
  }

  const url = new URL(request.url);
  const domainHint = url.searchParams.get('domain_hint') ?? undefined;

  return {
    secret: process.env.NEXTAUTH_SECRET,
    trustHost: true,
    session: { strategy: 'jwt' },
    providers: [
      OIDC({
        id: 'entra',
        name: `${tenant.name} Entra ID`,
        clientId: identityProvider.clientId,
        clientSecret: identityProvider.clientSecret,
        wellKnown: identityProvider.authority,
        checks: ['pkce', 'state'],
        authorization: {
          params: {
            scope: 'openid profile email offline_access',
            ...(domainHint ? { domain_hint: domainHint } : {})
          }
        },
        client: {
          token_endpoint_auth_method: 'client_secret_post'
        },
        redirectProxyUrl: identityProvider.redirectUri,
        profile(profile) {
          const readableProfile = profile as Record<string, unknown>;
          const email =
            (readableProfile.email as string | undefined) ??
            (readableProfile.preferred_username as string | undefined) ??
            (readableProfile.upn as string | undefined) ??
            '';
          const givenName =
            (readableProfile.given_name as string | undefined) ?? '';
          const familyName =
            (readableProfile.family_name as string | undefined) ?? '';

          return {
            id:
              (readableProfile.sub as string | undefined) ??
              (readableProfile.oid as string | undefined) ??
              email,
            email,
            name:
              (readableProfile.name as string | undefined) ??
              `${givenName} ${familyName}`.trim() ??
              email,
            image: readableProfile.picture as string | undefined,
            tenantSlug: tenant.slug
          };
        }
      })
    ],
    callbacks: {
      async signIn({ user, profile }) {
        const email =
          user.email ??
          (profile?.['email'] as string | undefined) ??
          (profile?.['preferred_username'] as string | undefined);
        if (!email) {
          return false;
        }

        const displayName =
          user.name ??
          (profile?.['name'] as string | undefined) ??
          [
            profile?.['given_name'] as string | undefined,
            profile?.['family_name'] as string | undefined
          ]
            .filter(Boolean)
            .join(' ') ||
          email;

        const image =
          user.image ?? (profile?.['picture'] as string | undefined);

        const dbUser = await prisma.user.upsert({
          where: { email },
          update: { name: displayName, image },
          create: { email, name: displayName, image }
        });

        const resolvedRole = resolveTenantRoleFromProfile(profile);

        await prisma.userTenant.upsert({
          where: {
            userId_tenantId: {
              tenantId: tenant.id,
              userId: dbUser.id
            }
          },
          update: { role: resolvedRole },
          create: {
            tenantId: tenant.id,
            userId: dbUser.id,
            role: resolvedRole
          }
        });

        (user as User).id = dbUser.id;
        (user as Record<string, unknown>).tenantId = tenant.id;
        (user as Record<string, unknown>).tenantSlug = tenant.slug;
        (user as Record<string, unknown>).tenantRole = resolvedRole;

        return true;
      },
      async jwt({ token, user }) {
        if (user) {
          const typedUser = user as User & {
            tenantId?: string;
            tenantSlug?: string;
            tenantRole?: TenantRole;
          };
          token.sub = typedUser.id;
          token.tenantId = typedUser.tenantId;
          token.tenantSlug = typedUser.tenantSlug;
          token.tenantRole = typedUser.tenantRole;
        }
        return token;
      },
      async session({ session, token }) {
        session.user ??= {} as typeof session.user;
        session.user.id = token.sub as string;
        session.user.email =
          session.user.email ?? (token.email as string | undefined) ?? null;
        session.user.name =
          session.user.name ?? (token.name as string | undefined) ?? null;

        (session.user as Record<string, unknown>).tenantId = token.tenantId;
        (session.user as Record<string, unknown>).tenantSlug =
          token.tenantSlug;
        (session.user as Record<string, unknown>).tenantRole =
          token.tenantRole;
        return session;
      }
    }
  };
};

export const { handlers, auth, signIn, signOut } = NextAuth(buildConfig);
