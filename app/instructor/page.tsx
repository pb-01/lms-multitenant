import { TenantRole } from '@prisma/client';
import Link from 'next/link';
import { requireRole } from '@/lib/auth/permissions';
import { prisma } from '@/lib/prisma';
import { getCurrentTenant } from '@/lib/server-tenant';

export default async function InstructorDashboardPage() {
  const session = await requireRole([
    TenantRole.INSTRUCTOR,
    TenantRole.ORG_ADMIN,
    TenantRole.PROVIDER_ADMIN
  ]);
  const tenant = await getCurrentTenant();

  const courses = await prisma.course.findMany({
    where: {
      tenantId: tenant.id
    },
    include: {
      modules: {
        include: {
          lessons: true
        }
      },
      _count: {
        select: {
          enrollments: true
        }
      }
    },
    orderBy: {
      updatedAt: 'desc'
    }
  });

  return (
    <section>
      <h1>Panel de Instructor</h1>
      <p className="muted-text">
        Administra cursos internos del tenant y consulta el progreso de tus
        cohortes.
      </p>

      <div className="card-grid" style={{ marginTop: '2rem' }}>
        {courses.map((course) => (
          <div className="card" key={course.id}>
            <h3>{course.title}</h3>
            <p className="muted-text">{course.description}</p>
            <p>
              Módulos: {course.modules.length} • Lecciones:{' '}
              {course.modules.reduce(
                (acc, module) => acc + module.lessons.length,
                0
              )}
            </p>
            <p>Inscritos: {course._count.enrollments}</p>
            <Link href={`/courses/${course.slug}`}>Ver curso</Link>
          </div>
        ))}
      </div>

      {courses.length === 0 && (
        <p className="muted-text">
          Todavía no hay cursos creados en este tenant. Usa el endpoint
          <code> POST /api/courses </code> o la sección de administración
          para crear el primero.
        </p>
      )}
    </section>
  );
}
