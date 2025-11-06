import { EnrollmentStatus } from '@prisma/client';
import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { prisma } from '@/lib/prisma';

interface RouteContext {
  params: {
    lessonId: string;
  };
}

export const POST = async (
  request: NextRequest,
  { params }: RouteContext
) => {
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

  const lesson = await prisma.lesson.findUnique({
    where: { id: params.lessonId },
    select: {
      id: true,
      courseId: true,
      course: {
        select: {
          id: true,
          tenantId: true,
          tenantCourses: {
            select: {
              tenantId: true
            }
          }
        }
      }
    }
  });

  if (
    !lesson ||
    !lesson.course ||
    (lesson.course.tenantId &&
      lesson.course.tenantId !== tenant.id) ||
    (!lesson.course.tenantId &&
      !lesson.course.tenantCourses.some(
        (tc) => tc.tenantId === tenant.id
      ))
  ) {
    return NextResponse.json(
      { error: 'Lesson not available for tenant.' },
      { status: 404 }
    );
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      courseId: lesson.courseId,
      userId: session.user.id,
      tenantId: tenant.id
    }
  });

  if (!enrollment) {
    return NextResponse.json(
      { error: 'User is not enrolled in this course.' },
      { status: 403 }
    );
  }

  const progress = await prisma.lessonProgress.upsert({
    where: {
      lessonId_userId: {
        lessonId: lesson.id,
        userId: session.user.id
      }
    },
    update: {
      completed: true,
      completedAt: new Date()
    },
    create: {
      lessonId: lesson.id,
      userId: session.user.id,
      completed: true,
      completedAt: new Date()
    }
  });

  const totalLessons = await prisma.lesson.count({
    where: { courseId: lesson.courseId }
  });

  const completed = await prisma.lessonProgress.count({
    where: {
      lesson: { courseId: lesson.courseId },
      userId: session.user.id,
      completed: true
    }
  });

  const updatedEnrollment = await prisma.enrollment.update({
    where: { id: enrollment.id },
    data: {
      progress: totalLessons === 0 ? 1 : completed / totalLessons,
      status:
        totalLessons > 0 && completed === totalLessons
          ? EnrollmentStatus.COMPLETED
          : enrollment.status
    }
  });

  return NextResponse.json({
    progress,
    enrollment: updatedEnrollment
  });
};
