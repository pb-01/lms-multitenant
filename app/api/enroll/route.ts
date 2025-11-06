import { AudienceCode, TenantRole } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { hasRequiredRole } from '@/lib/auth/permissions';
import { prisma } from '@/lib/prisma';

const enrollSchema = z.object({
  email: z.string().email(),
  name: z.string().optional(),
  courseId: z.string().cuid().optional(),
  courseSlug: z.string().optional(),
  audienceCode: z.nativeEnum(AudienceCode).optional()
});

export const POST = async (request: NextRequest) => {
  const tenant = await getTenantFromRequest(request);
  if (!tenant) {
    return NextResponse.json(
      { error: 'Tenant not resolved for request.' },
      { status: 404 }
    );
  }

  const session = await auth();
  if (!session?.user || session.user.tenantId !== tenant.id) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  if (
    !hasRequiredRole(session.user.tenantRole, [
      TenantRole.INSTRUCTOR,
      TenantRole.ORG_ADMIN,
      TenantRole.PROVIDER_ADMIN
    ])
  ) {
    return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
  }

  const json = await request.json().catch(() => null);
  if (!json) {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400 }
    );
  }

  const parsed = enrollSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload.', issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { email, name, courseId, courseSlug, audienceCode } = parsed.data;

  let course = null;

  if (courseId) {
    course = await prisma.course.findFirst({
      where: {
        id: courseId,
        OR: [
          { tenantId: tenant.id },
          {
            tenantId: null,
            tenantCourses: {
              some: { tenantId: tenant.id }
            }
          }
        ]
      }
    });
  } else if (courseSlug) {
    course = await prisma.course.findFirst({
      where: {
        slug: courseSlug,
        OR: [
          { tenantId: tenant.id },
          {
            tenantId: null,
            tenantCourses: {
              some: { tenantId: tenant.id }
            }
          }
        ]
      }
    });
  } else if (audienceCode) {
    course = await prisma.course.findFirst({
      where: {
        audienceCode,
        published: true,
        OR: [
          { tenantId: tenant.id },
          {
            tenantId: null,
            tenantCourses: {
              some: { tenantId: tenant.id }
            }
          }
        ]
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  if (!course) {
    return NextResponse.json(
      { error: 'Course not found for tenant context.' },
      { status: 404 }
    );
  }

  const user = await prisma.user.upsert({
    where: { email },
    update: { name: name ?? undefined },
    create: { email, name: name ?? email.split('@')[0] }
  });

  await prisma.userTenant.upsert({
    where: {
      userId_tenantId: {
        userId: user.id,
        tenantId: tenant.id
      }
    },
    update: {},
    create: {
      userId: user.id,
      tenantId: tenant.id,
      role: TenantRole.STUDENT
    }
  });

  const enrollment = await prisma.enrollment.upsert({
    where: {
      courseId_userId: {
        courseId: course.id,
        userId: user.id
      }
    },
    update: {},
    create: {
      tenantId: tenant.id,
      courseId: course.id,
      userId: user.id
    }
  });

  return NextResponse.json(
    { enrollment },
    { status: 201 }
  );
};
