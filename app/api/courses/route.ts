import { AudienceCode, TenantRole, TenantCourseVisibility } from '@prisma/client';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { hasRequiredRole } from '@/lib/auth/permissions';
import { prisma } from '@/lib/prisma';

const createCourseSchema = z.object({
  title: z.string().min(3),
  slug: z.string().min(3).regex(/^[a-z0-9-]+$/),
  description: z.string().min(12),
  audienceCode: z.nativeEnum(AudienceCode),
  published: z.boolean().optional(),
  moduleTitle: z.string().optional(),
  lessons: z
    .array(
      z.object({
        title: z.string().min(1),
        slug: z.string().min(1).regex(/^[a-z0-9-]+$/),
        videoUrl: z.string().url().optional(),
        contentMd: z.string().optional(),
        position: z.number().int().positive().optional()
      })
    )
    .optional()
});

export const GET = async (request: NextRequest) => {
  const tenant = await getTenantFromRequest(request);
  if (!tenant) {
    return NextResponse.json(
      { error: 'Tenant not resolved for request.' },
      { status: 404 }
    );
  }

  const courses = await prisma.course.findMany({
    where: {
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
      ],
      published: true
    },
    include: {
      audience: true,
      modules: {
        include: {
          lessons: {
            orderBy: { position: 'asc' }
          }
        },
        orderBy: { position: 'asc' }
      }
    },
    orderBy: { createdAt: 'desc' }
  });

  return NextResponse.json({ courses });
};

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

  const parsed = createCourseSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload.', issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { lessons = [], moduleTitle, ...courseData } = parsed.data;

  const course = await prisma.course.create({
    data: {
      tenantId: tenant.id,
      title: courseData.title,
      slug: courseData.slug,
      description: courseData.description,
      audienceCode: courseData.audienceCode,
      published: courseData.published ?? false
    }
  });

  const module =
    lessons.length > 0
      ? await prisma.module.create({
          data: {
            courseId: course.id,
            title: moduleTitle ?? 'Module 1',
            position: 1,
            lessons: {
              create: lessons.map((lesson, index) => ({
                courseId: course.id,
                title: lesson.title,
                slug: lesson.slug,
                videoUrl: lesson.videoUrl,
                contentMd: lesson.contentMd,
                position: lesson.position ?? index + 1
              }))
            }
          },
          include: {
            lessons: true
          }
        })
      : null;

  const createdCourse = await prisma.course.findUnique({
    where: { id: course.id },
    include: {
      audience: true,
      modules: {
        include: {
          lessons: {
            orderBy: { position: 'asc' }
          }
        },
        orderBy: { position: 'asc' }
      }
    }
  });

  return NextResponse.json(
    { course: createdCourse, module },
    { status: 201 }
  );
};
