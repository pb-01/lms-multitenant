import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { prisma } from '@/lib/prisma';

interface RouteContext {
  params: {
    lessonId: string;
  };
}

const attemptSchema = z.object({
  answers: z.record(z.any())
});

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

  const json = await request.json().catch(() => null);
  if (!json) {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400 }
    );
  }

  const parsed = attemptSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload.', issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const lesson = await prisma.lesson.findUnique({
    where: { id: params.lessonId },
    select: {
      id: true,
      courseId: true,
      course: {
        select: {
          tenantId: true,
          tenantCourses: {
            select: { tenantId: true }
          }
        }
      },
      quiz: {
        select: {
          id: true,
          payload: true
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

  if (!lesson.quiz) {
    return NextResponse.json(
      { error: 'Quiz not configured for lesson.' },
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

  const payload = lesson.quiz.payload as {
    questions?: Array<{
      id: string;
      answer?: unknown;
    }>;
  };

  const questions = payload.questions ?? [];

  let score = 0;
  if (questions.length) {
    const correct = questions.filter((question) => {
      const expected = question.answer;
      const received = parsed.data.answers[question.id];
      return JSON.stringify(expected) === JSON.stringify(received);
    }).length;
    score = Math.round((correct / questions.length) * 100) / 100;
  }

  const attempt = await prisma.quizAttempt.create({
    data: {
      quizId: lesson.quiz.id,
      userId: session.user.id,
      responses: parsed.data.answers,
      score,
      completedAt: new Date()
    }
  });

  return NextResponse.json({ attempt });
};
