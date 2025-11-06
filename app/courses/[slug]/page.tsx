import { notFound } from 'next/navigation';
import Link from 'next/link';
import { TenantCourseVisibility } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/server-tenant';

interface CoursePageProps {
  params: {
    slug: string;
  };
}

export default async function CourseDetailPage({
  params
}: CoursePageProps) {
  const tenant = await getCurrentTenant();

  const course = await prisma.course.findFirst({
    where: {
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
    }
  });

  if (!course) {
    notFound();
  }

  return (
    <article>
      <h1>{course.title}</h1>
      <p className="muted-text">{course.description}</p>
      <p>
        Audiencia:{' '}
        <strong>{course.audience?.name ?? course.audienceCode}</strong>
      </p>

      {course.modules.map((module) => (
        <section key={module.id} style={{ marginTop: '1.5rem' }}>
          <h2>{module.title}</h2>
          <ul>
            {module.lessons.map((lesson) => (
              <li key={lesson.id}>
                <Link href={`/learn/${course.slug}/${lesson.id}`}>
                  {lesson.title}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  );
}
