import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { prisma } from '@/lib/prisma';

export const GET = async (request: NextRequest) => {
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

  const enrollments = await prisma.enrollment.findMany({
    where: {
      tenantId: tenant.id,
      userId: session.user.id
    },
    include: {
      course: {
        select: {
          id: true,
          title: true,
          slug: true
        }
      }
    },
    orderBy: {
      createdAt: 'asc'
    }
  });

  const courseIds = enrollments.map((enrollment) => enrollment.courseId);

  if (courseIds.length === 0) {
    return NextResponse.json({ enrollments: [] });
  }

  const lessons = await prisma.lesson.findMany({
    where: {
      courseId: { in: courseIds }
    },
    select: {
      id: true,
      courseId: true
    }
  });

  const lessonIds = lessons.map((lesson) => lesson.id);

  const completedLessons = await prisma.lessonProgress.findMany({
    where: {
      lessonId: { in: lessonIds },
      userId: session.user.id,
      completed: true
    },
    select: {
      lessonId: true
    }
  });

  const completedByLessonId = new Set(
    completedLessons.map((progress) => progress.lessonId)
  );

  const totalLessonsByCourse = lessons.reduce<Record<string, number>>(
    (acc, lesson) => {
      acc[lesson.courseId] = (acc[lesson.courseId] ?? 0) + 1;
      return acc;
    },
    {}
  );

  const completedByCourse = lessons.reduce<Record<string, number>>(
    (acc, lesson) => {
      if (completedByLessonId.has(lesson.id)) {
        acc[lesson.courseId] = (acc[lesson.courseId] ?? 0) + 1;
      }
      return acc;
    },
    {}
  );

  const payload = enrollments.map((enrollment) => {
    const total = totalLessonsByCourse[enrollment.courseId] ?? 0;
    const completed = completedByCourse[enrollment.courseId] ?? 0;
    const progress =
      total === 0 ? 0 : Math.round((completed / total) * 100) / 100;

    return {
      enrollmentId: enrollment.id,
      status: enrollment.status,
      progress,
      course: enrollment.course
    };
  });

  return NextResponse.json({ enrollments: payload });
};
