import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { auth } from '@/lib/auth';
import { getTenantFromRequest } from '@/lib/api/tenant';
import { prisma } from '@/lib/prisma';

interface RouteContext {
  params: {
    assignmentId: string;
  };
}

const submissionSchema = z.object({
  content: z.string().min(1),
  attachments: z.array(z.any()).optional()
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

  const parsed = submissionSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid payload.', issues: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const assignment = await prisma.assignment.findUnique({
    where: { id: params.assignmentId },
    select: {
      id: true,
      lesson: {
        select: {
          courseId: true,
          course: {
            select: {
              tenantId: true,
              tenantCourses: {
                select: { tenantId: true }
              }
            }
          }
        }
      }
    }
  });

  if (
    !assignment ||
    !assignment.lesson.course ||
    (assignment.lesson.course.tenantId &&
      assignment.lesson.course.tenantId !== tenant.id) ||
    (!assignment.lesson.course.tenantId &&
      !assignment.lesson.course.tenantCourses.some(
        (tc) => tc.tenantId === tenant.id
      ))
  ) {
    return NextResponse.json(
      { error: 'Assignment not available for tenant.' },
      { status: 404 }
    );
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      courseId: assignment.lesson.courseId,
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

  const submission = await prisma.submission.upsert({
    where: {
      assignmentId_userId: {
        assignmentId: assignment.id,
        userId: session.user.id
      }
    },
    update: {
      content: parsed.data.content,
      attachments: parsed.data.attachments,
      submittedAt: new Date()
    },
    create: {
      assignmentId: assignment.id,
      userId: session.user.id,
      content: parsed.data.content,
      attachments: parsed.data.attachments,
      submittedAt: new Date()
    }
  });

  return NextResponse.json({ submission }, { status: 201 });
};
