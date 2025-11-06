import { notFound } from 'next/navigation';
import Link from 'next/link';
import { TenantCourseVisibility } from '@prisma/client';
import { auth } from '@/lib/auth';
import { getCurrentTenant } from '@/lib/server-tenant';
import { prisma } from '@/lib/prisma';
import { LessonCompleteButton } from '@/components/lesson-complete-button';
import { QuizAttemptForm } from '@/components/quiz-attempt-form';
import { AssignmentSubmitForm } from '@/components/assignment-submit-form';

interface LearnPageProps {
  params: {
    slug: string;
    lessonId: string;
  };
}

export default async function LearnLessonPage({
  params
}: LearnPageProps) {
  const [tenant, session] = await Promise.all([
    getCurrentTenant(),
    auth()
  ]);

  const lesson = await prisma.lesson.findFirst({
    where: {
      id: params.lessonId,
      course: {
        slug: params.slug,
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
    },
    include: {
      module: true,
      course: {
        select: {
          id: true,
          title: true,
          slug: true
        }
      },
      quiz: true,
      assignment: true
    }
  });

  if (!lesson) {
    notFound();
  }

  const questions = Array.isArray(
    (lesson.quiz?.payload as Record<string, unknown>)?.questions
  )
    ? ((lesson.quiz?.payload as { questions: Array<unknown> })
        .questions as Array<{
        id: string;
        prompt: string;
        type?: string;
        options?: string[];
      }>)
    : [];

  return (
    <article>
      <Link href={`/courses/${lesson.course.slug}`}>⬅ Volver al curso</Link>
      <h1>{lesson.title}</h1>
      <p className="muted-text">Módulo: {lesson.module.title}</p>

      {lesson.videoUrl && (
        <div style={{ margin: '1rem 0' }}>
          <video
            controls
            width="100%"
            style={{ borderRadius: '1rem' }}
            src={lesson.videoUrl}
          />
        </div>
      )}

      {lesson.contentMd && (
        <pre
          style={{
            whiteSpace: 'pre-wrap',
            background: 'rgba(15,23,42,0.5)',
            padding: '1rem',
            borderRadius: '1rem'
          }}
        >
          {lesson.contentMd}
        </pre>
      )}

      {session?.user ? (
        <div style={{ marginTop: '1.5rem' }}>
          <LessonCompleteButton lessonId={lesson.id} />
        </div>
      ) : (
        <p>
          <Link href="/api/auth/signin">Inicia sesión</Link> para registrar tu
          progreso.
        </p>
      )}

      {lesson.quiz && session?.user && (
        <section style={{ marginTop: '2rem' }}>
          <QuizAttemptForm
            lessonId={lesson.id}
            questions={questions}
          />
        </section>
      )}

      {lesson.assignment && session?.user && (
        <section style={{ marginTop: '2rem' }}>
          <h3>Asignación</h3>
          <p>{lesson.assignment.instructions}</p>
          <AssignmentSubmitForm assignmentId={lesson.assignment.id} />
        </section>
      )}
    </article>
  );
}
