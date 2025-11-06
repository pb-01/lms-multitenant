import { TenantRole } from '@prisma/client';
import { auth } from './index';

const roleRank: Record<TenantRole, number> = {
  [TenantRole.STUDENT]: 0,
  [TenantRole.INSTRUCTOR]: 1,
  [TenantRole.ORG_ADMIN]: 2,
  [TenantRole.PROVIDER_ADMIN]: 3
};

export const hasRequiredRole = (
  currentRole: TenantRole | null | undefined,
  requirement: TenantRole | TenantRole[]
): boolean => {
  if (!currentRole) {
    return false;
  }

  const requiredRoles = Array.isArray(requirement)
    ? requirement
    : [requirement];

  return requiredRoles.some(
    (role) => roleRank[currentRole] >= roleRank[role]
  );
};

export const requireRole = async (
  requirement: TenantRole | TenantRole[]
) => {
  const session = await auth();
  if (!session?.user?.tenantRole) {
    throw new Error('Authentication required.');
  }

  if (!hasRequiredRole(session.user.tenantRole, requirement)) {
    throw new Error('You do not have permissions for this operation.');
  }

  return session;
};
