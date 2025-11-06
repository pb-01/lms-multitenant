import { headers } from 'next/headers';
import { cache } from 'react';
import { getTenantByRequestHeaders } from './tenant';

export const getCurrentTenant = cache(async () => {
  const tenant = await getTenantByRequestHeaders(headers());
  if (!tenant) {
    throw new Error('Tenant not found for the incoming request.');
  }
  return tenant;
});
