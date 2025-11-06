import type { TenantRole } from '@prisma/client';
import type { DefaultSession, DefaultUser } from 'next-auth';

declare module 'next-auth' {
  interface Session extends DefaultSession {
    user: DefaultSession['user'] & {
      id: string;
      tenantId?: string;
      tenantSlug?: string;
      tenantRole?: TenantRole;
    };
  }

  interface User extends DefaultUser {
    tenantId?: string;
    tenantSlug?: string;
    tenantRole?: TenantRole;
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    tenantId?: string;
    tenantSlug?: string;
    tenantRole?: TenantRole;
  }
}
