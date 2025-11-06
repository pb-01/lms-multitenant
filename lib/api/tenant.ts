import type { NextRequest } from 'next/server';
import { getTenantByRequestHeaders } from '../tenant';

export const getTenantFromRequest = (request: NextRequest) => {
  return getTenantByRequestHeaders(request.headers);
};
