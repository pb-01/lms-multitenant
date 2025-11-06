import Link from 'next/link';
import { TenantCourseVisibility } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/server-tenant';

export default async function HomePage() {
  const tenant = await getCurrentTenant();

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
      audience: true
    },
    orderBy: {
      title: 'asc'
    }
  });

  const grouped = courses.reduce<
    Record<string, typeof courses>
  >((acc, course) => {
    const audience = course.audience?.name ?? course.audienceCode;
    acc[audience] = acc[audience] ? [...acc[audience], course] : [course];
    return acc;
  }, {});

  return (
    <section>
      <h1>Bienvenido a {tenant.name}</h1>
      <p className="muted-text">
        Explora el catálogo personalizado por audiencia y comienza a aprender.
      </p>

      {Object.entries(grouped).map(([audienceName, audienceCourses]) => (
        <section key={audienceName} style={{ marginTop: '2rem' }}>
          <h2>{audienceName}</h2>
          <div className="card-grid">
            {audienceCourses.map((course) => (
              <Link
                key={course.id}
                href={`/courses/${course.slug}`}
                className="card"
              >
                <h3>{course.title}</h3>
                <p className="muted-text">{course.description}</p>
                <small>Slug: {course.slug}</small>
              </Link>
            ))}
          </div>
        </section>
      ))}

      {courses.length === 0 && (
        <p className="muted-text">
          Este tenant aún no tiene cursos publicados. Inicia sesión como
          administrador o instructor para crear el primero.
        </p>
      )}
    </section>
  );
}
