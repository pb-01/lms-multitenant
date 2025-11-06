import {
  AudienceCode,
  CohortSource,
  IdentityProviderType,
  PrismaClient,
  TenantRole
} from '@prisma/client';

const prisma = new PrismaClient();

const audiencesSeed: Array<{ code: AudienceCode; name: string }> = [
  { code: AudienceCode.CORE, name: 'Core Workforce' },
  { code: AudienceCode.EXEC, name: 'Executive Leadership' },
  { code: AudienceCode.FIN, name: 'Finance & Compliance' },
  { code: AudienceCode.IT, name: 'IT & Security' }
];

async function main() {
  const tenant = await prisma.tenant.upsert({
    where: { slug: 'demo' },
    update: {
      name: 'Demo Tenant',
      brandingJson: {
        primaryColor: '#2563eb',
        secondaryColor: '#1e293b',
        logoUrl: '/branding/demo-logo.svg'
      }
    },
    create: {
      slug: 'demo',
      name: 'Demo Tenant',
      brandingJson: {
        primaryColor: '#2563eb',
        secondaryColor: '#1e293b',
        logoUrl: '/branding/demo-logo.svg'
      }
    }
  });

  await Promise.all(
    audiencesSeed.map((audience) =>
      prisma.audience.upsert({
        where: { code: audience.code },
        update: { name: audience.name },
        create: audience
      })
    )
  );

  const authority =
    process.env.SEED_IDP_AUTHORITY ??
    'https://login.microsoftonline.com/00000000-0000-0000-0000-000000000000/v2.0';
  const clientId =
    process.env.SEED_IDP_CLIENT_ID ?? '11111111-1111-1111-1111-111111111111';
  const clientSecret = process.env.SEED_IDP_CLIENT_SECRET ?? 'dummy-secret';
  const redirectUri =
    process.env.SEED_IDP_REDIRECT_URI ??
    'http://localhost:3000/api/auth/callback/entra';

  await prisma.identityProvider.upsert({
    where: {
      tenantId_type: {
        tenantId: tenant.id,
        type: IdentityProviderType.OIDC
      }
    },
    update: {
      authority,
      clientId,
      clientSecret,
      redirectUri
    },
    create: {
      tenantId: tenant.id,
      type: IdentityProviderType.OIDC,
      authority,
      clientId,
      clientSecret,
      redirectUri,
      metadataJson: {
        description: 'Demo Microsoft Entra ID connection'
      }
    }
  });

  const courseIds: string[] = [];
  for (const audience of audiencesSeed) {
    const slug = `${audience.code.toLowerCase()}-foundations`;
    const course = await prisma.course.upsert({
      where: {
        tenantId_slug: {
          tenantId: null,
          slug
        }
      },
      update: {
        title: `${audience.name} Foundations`,
        description: `Overview course for the ${audience.name} audience.`,
        published: true
      },
      create: {
        tenantId: null,
        title: `${audience.name} Foundations`,
        slug,
        description: `Overview course for the ${audience.name} audience.`,
        audienceCode: audience.code,
        published: true
      }
    });
    courseIds.push(course.id);

    await prisma.tenantCourse.upsert({
      where: {
        tenantId_courseId: {
          tenantId: tenant.id,
          courseId: course.id
        }
      },
      update: {},
      create: {
        tenantId: tenant.id,
        courseId: course.id
      }
    });

    const module = await prisma.module.upsert({
      where: {
        courseId_position: {
          courseId: course.id,
          position: 1
        }
      },
      update: {
        title: `${audience.name} Overview`
      },
      create: {
        courseId: course.id,
        title: `${audience.name} Overview`,
        position: 1
      }
    });

    const lessonSlug = `${slug}-introduction`;
    const lesson = await prisma.lesson.upsert({
      where: {
        courseId_slug: {
          courseId: course.id,
          slug: lessonSlug
        }
      },
      update: {
        title: `${audience.name} Introduction`,
        contentMd: `# Welcome\n\nThis lesson introduces the ${audience.name} program.`,
        videoUrl: 'https://videos.example.com/demo-intro.mp4'
      },
      create: {
        courseId: course.id,
        moduleId: module.id,
        title: `${audience.name} Introduction`,
        slug: lessonSlug,
        videoUrl: 'https://videos.example.com/demo-intro.mp4',
        contentMd: `# Welcome\n\nThis lesson introduces the ${audience.name} program.`,
        position: 1
      }
    });

    await prisma.quiz.upsert({
      where: { lessonId: lesson.id },
      update: {
        payload: {
          questions: [
            {
              id: 'q1',
              prompt: `What is the focus of the ${audience.name} curriculum?`,
              type: 'single_choice',
              options: ['Foundations', 'Advanced topics', 'Unrelated content'],
              answer: 0
            }
          ]
        }
      },
      create: {
        lessonId: lesson.id,
        payload: {
          questions: [
            {
              id: 'q1',
              prompt: `What is the focus of the ${audience.name} curriculum?`,
              type: 'single_choice',
              options: ['Foundations', 'Advanced topics', 'Unrelated content'],
              answer: 0
            }
          ]
        }
      }
    });

    await prisma.assignment.upsert({
      where: { lessonId: lesson.id },
      update: {
        instructions: `Summarize three learning goals for the ${audience.name} program.`
      },
      create: {
        lessonId: lesson.id,
        instructions: `Summarize three learning goals for the ${audience.name} program.`,
        metadata: {
          expectedWordCount: 250
        }
      }
    });
  }

  const providerAdmin = await prisma.user.upsert({
    where: { email: 'provider.admin@lms.local' },
    update: { name: 'Provider Admin' },
    create: {
      email: 'provider.admin@lms.local',
      name: 'Provider Admin'
    }
  });

  await prisma.userTenant.upsert({
    where: {
      userId_tenantId: {
        userId: providerAdmin.id,
        tenantId: tenant.id
      }
    },
    update: { role: TenantRole.PROVIDER_ADMIN },
    create: {
      userId: providerAdmin.id,
      tenantId: tenant.id,
      role: TenantRole.PROVIDER_ADMIN
    }
  });

  const instructor = await prisma.user.upsert({
    where: { email: 'instructor@demo.local' },
    update: { name: 'Demo Instructor' },
    create: {
      email: 'instructor@demo.local',
      name: 'Demo Instructor'
    }
  });

  await prisma.userTenant.upsert({
    where: {
      userId_tenantId: {
        userId: instructor.id,
        tenantId: tenant.id
      }
    },
    update: { role: TenantRole.INSTRUCTOR },
    create: {
      userId: instructor.id,
      tenantId: tenant.id,
      role: TenantRole.INSTRUCTOR
    }
  });

  const studentEmails = [
    { email: 'student1@demo.local', name: 'Demo Student 1' },
    { email: 'student2@demo.local', name: 'Demo Student 2' },
    { email: 'student3@demo.local', name: 'Demo Student 3' }
  ];

  const students = [];
  for (const student of studentEmails) {
    const user = await prisma.user.upsert({
      where: { email: student.email },
      update: { name: student.name },
      create: {
        email: student.email,
        name: student.name
      }
    });
    await prisma.userTenant.upsert({
      where: {
        userId_tenantId: {
          userId: user.id,
          tenantId: tenant.id
        }
      },
      update: { role: TenantRole.STUDENT },
      create: {
        userId: user.id,
        tenantId: tenant.id,
        role: TenantRole.STUDENT
      }
    });
    students.push(user);
  }

  const cohort = await prisma.cohort.upsert({
    where: {
      tenantId_source_externalId: {
        tenantId: tenant.id,
        source: CohortSource.PHISHING,
        externalId: 'demo-campaign'
      }
    },
    update: {},
    create: {
      tenantId: tenant.id,
      source: CohortSource.PHISHING,
      externalId: 'demo-campaign',
      audienceCode: AudienceCode.CORE
    }
  });

  await Promise.all(
    students.map((student) =>
      prisma.cohortMember.upsert({
        where: {
          cohortId_userId: {
            cohortId: cohort.id,
            userId: student.id
          }
        },
        update: {},
        create: {
          cohortId: cohort.id,
          userId: student.id
        }
      })
    )
  );

  await Promise.all(
    students.flatMap((student) =>
      courseIds.map((courseId) =>
        prisma.enrollment.upsert({
          where: {
            courseId_userId: {
              courseId,
              userId: student.id
            }
          },
          update: {},
          create: {
            tenantId: tenant.id,
            courseId,
            userId: student.id,
            cohortId: cohort.id
          }
        })
      )
    )
  );
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
