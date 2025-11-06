import {
  AudienceCode,
  CohortSource,
  EnrollmentStatus,
  TenantRole,
  TenantCourseVisibility
} from '@prisma/client';
import { headers } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/prisma';
import { parseTenantSlugFromHost } from '@/lib/tenant';

const phishingPayloadSchema = z.object({
  tenantSlug: z.string().min(1),
  campaignId: z.string().min(1),
  audienceCode: z.nativeEnum(AudienceCode),
  event: z.enum(['created', 'result', 'completed']),
  metrics: z.record(z.any()).optional(),
  users: z
    .array(
      z.object({
        email: z.string().email(),
        name: z.string().optional()
      })
    )
    .nonempty()
});

const ensureTenantBySlug = async (slug: string) => {
  return prisma.tenant.findUnique({
    where: { slug },
    include: {
      tenantCourses: true
    }
  });
};

const ensureUserForTenant = async (
  tenantId: string,
  email: string,
  name?: string
) => {
  const user = await prisma.user.upsert({
    where: { email },
    update: { name: name ?? undefined },
    create: { email, name: name ?? email.split('@')[0] }
  });

  await prisma.userTenant.upsert({
    where: {
      userId_tenantId: {
        tenantId,
        userId: user.id
      }
    },
    update: {},
    create: {
      tenantId,
      userId: user.id,
      role: TenantRole.STUDENT
    }
  });

  return user;
};

export const POST = async (request: NextRequest) => {
  const body = await request.json().catch(() => null);
  if (!body) {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400 }
    );
  }

  const parsed = phishingPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload.', issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const {
    tenantSlug,
    campaignId,
    audienceCode,
    event,
    metrics,
    users
  } = parsed.data;

  const tenant =
    (await ensureTenantBySlug(tenantSlug)) ??
    (await ensureTenantBySlug(
      parseTenantSlugFromHost(headers().get('host'))
    ));

  if (!tenant) {
    return NextResponse.json(
      { error: `Tenant "${tenantSlug}" was not found.` },
      { status: 404 }
    );
  }

  const cohort = await prisma.cohort.upsert({
    where: {
      tenantId_source_externalId: {
        tenantId: tenant.id,
        source: CohortSource.PHISHING,
        externalId: campaignId
      }
    },
    update: {
      audienceCode
    },
    create: {
      tenantId: tenant.id,
      source: CohortSource.PHISHING,
      externalId: campaignId,
      audienceCode
    }
  });

  const courses = await prisma.course.findMany({
    where: {
      audienceCode,
      published: true,
      OR: [
        { tenantId: tenant.id },
        {
          tenantId: null,
          tenantCourses: {
            some: {
              tenantId: tenant.id,
              visibility: TenantCourseVisibility.ACTIVE
            }
          }
        }
      ]
    }
  });

  await Promise.all(
    users.map(async ({ email, name }) => {
      const user = await ensureUserForTenant(tenant.id, email, name);

      await prisma.cohortMember.upsert({
        where: {
          cohortId_userId: {
            cohortId: cohort.id,
            userId: user.id
          }
        },
        update: {},
        create: {
          cohortId: cohort.id,
          userId: user.id
        }
      });

      await Promise.all(
        courses.map((course) =>
          prisma.enrollment.upsert({
            where: {
              courseId_userId: {
                courseId: course.id,
                userId: user.id
              }
            },
            update: {
              tenantId: tenant.id,
              cohortId: cohort.id
            },
            create: {
              tenantId: tenant.id,
              courseId: course.id,
              userId: user.id,
              cohortId: cohort.id
            }
          })
        )
      );

      if (event === 'completed') {
        await prisma.enrollment.updateMany({
          where: {
            tenantId: tenant.id,
            userId: user.id,
            courseId: { in: courses.map((course) => course.id) }
          },
          data: {
            status: EnrollmentStatus.COMPLETED,
            progress: 1
          }
        });
      }

      if (event === 'result' && metrics?.progress !== undefined) {
        await prisma.enrollment.updateMany({
          where: {
            tenantId: tenant.id,
            userId: user.id,
            courseId: { in: courses.map((course) => course.id) }
          },
          data: {
            progress: Number(metrics.progress)
          }
        });
      }
    })
  );

  return NextResponse.json({
    status: 'ok',
    cohortId: cohort.id,
    processedUsers: users.length,
    courses: courses.map((course) => ({
      id: course.id,
      title: course.title
    }))
  });
};
