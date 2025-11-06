# LMS Multi-tenant con Next.js 15 + Prisma

Plataforma LMS con capacidades multi-tenant por subdominio, Single Sign-On por tenant con Microsoft Entra ID, catálogo por audiencias y webhooks de campañas de phishing.

## Stack

- Next.js 15 (App Router) + TypeScript
- Prisma ORM + PostgreSQL
- NextAuth (Auth.js v5) con proveedor OIDC dinámico
- PostgreSQL como base de datos principal

## Requisitos

- Node.js 18.17+ (recomendado 20.x)
- PostgreSQL 13+
- pnpm/npm/yarn para manejar dependencias

## Instalación

1. Clona el repositorio y entra al directorio.
2. Copia el archivo de variables de entorno y completa los valores:

   ```bash
   cp .env.example .env
   ```

3. Instala dependencias:

   ```bash
   npm install
   ```

4. Configura la base de datos:

   ```bash
   npm run db:push
   npm run db:seed
   ```

5. Levanta el entorno de desarrollo:

   ```bash
   npm run dev
   ```

La aplicación quedará disponible en `http://localhost:3000`.

## Variables de entorno relevantes

| Variable | Descripción |
| --- | --- |
| `DATABASE_URL` | Cadena de conexión a PostgreSQL |
| `NEXTAUTH_SECRET` | Secreto de NextAuth (genera con `openssl rand -hex 32`) |
| `NEXTAUTH_URL` | URL pública base (ej. `http://localhost:3000`) |
| `DEFAULT_TENANT_SLUG` | Tenant base a usar cuando no se detecta subdominio (por defecto `demo`) |
| `TENANT_BASE_DOMAINS` | Lista separada por comas de dominios raíz (`mi-lms.com,otrodominio.com`) para extraer el slug del subdominio |
| `SEED_IDP_*` | Variables auxiliares usadas por `prisma/seed.ts` para generar un Identity Provider ficticio |

## Modelo de datos

La definición completa se encuentra en `prisma/schema.prisma` e incluye:

- `Tenant`, `IdentityProvider`, `User`, `UserTenant` (roles `PROVIDER_ADMIN`, `ORG_ADMIN`, `INSTRUCTOR`, `STUDENT`)
- Catálogo académico: `Audience`, `Course`, `Module`, `Lesson`, `Quiz`, `Assignment`, `Submission`
- Publicación global por tenant: `TenantCourse`
- Gestión de cohortes y campañas phishing: `Cohort`, `CohortMember`, `Enrollment`, `LessonProgress`, `QuizAttempt`

## Flujo de autenticación Microsoft Entra ID

1. Entra al [portal de Microsoft Entra ID](https://entra.microsoft.com/).
2. Registra una nueva aplicación:
   - Tipo: Aplicación web.
   - URI de redirección: `https://*.mi-lms.com/api/auth/callback/entra` (usa comodín o registra uno por tenant).
   - Habilita `ID tokens` y `Access tokens`.
3. Crea un secreto de cliente y guarda el valor.
4. Copia el `Directory (tenant) ID` y `Application (client) ID`.
5. Obtén el endpoint de discovery OIDC específico por tenant:

   ```
   https://login.microsoftonline.com/<TENANT_ID>/v2.0/.well-known/openid-configuration
   ```

6. Registra estos valores en `admin/tenant` o directamente en la tabla `IdentityProvider`.
7. Opcional: habilita `domain_hint` para acelerar el login (`https://login.microsoftonline.com/<TENANT_ID>/oauth2/v2.0/authorize?...&domain_hint=acme.com`).

## Agregar un nuevo tenant y su SSO

1. Crear el tenant (Prisma o SQL):

   ```ts
   const tenant = await prisma.tenant.create({
     data: {
       slug: 'acme',
       name: 'Acme Corp',
       brandingJson: { primaryColor: '#2563eb' }
     }
   });
   ```

2. Registrar su proveedor OIDC:

   ```ts
   await prisma.identityProvider.create({
     data: {
       tenantId: tenant.id,
       type: 'OIDC',
       authority: 'https://login.microsoftonline.com/<TENANT_ID>/v2.0/.well-known/openid-configuration',
       clientId: '<CLIENT_ID>',
       clientSecret: '<CLIENT_SECRET>',
       redirectUri: 'https://acme.mi-lms.com/api/auth/callback/entra'
     }
   });
   ```

3. Asignar usuarios iniciales:

   ```ts
   await prisma.userTenant.create({
     data: {
       userId,
       tenantId: tenant.id,
       role: 'ORG_ADMIN'
     }
   });
   ```

4. Publicar cursos globales para el nuevo tenant:

   ```ts
   await prisma.tenantCourse.create({
     data: { tenantId: tenant.id, courseId }
   });
   ```

## Mapeo subdominio → tenant

- Los tenants se resuelven a partir del host (`clienteA.mi-lms.com` → slug `clienteA`).
- Ajusta `TENANT_BASE_DOMAINS` para que la detección de slug elimine los dominios esperados.
- Para entornos locales (`localhost:3000`) se usa `DEFAULT_TENANT_SLUG`.
- Si necesitas dominios personalizados, puedes añadir un reverse proxy que establezca la cabecera `x-tenant-slug`.

## Webhook de campañas de phishing

Endpoint: `POST /api/hooks/phishing`

Payload esperado:

```json
{
  "tenantSlug": "demo",
  "campaignId": "phish-2024-07",
  "audienceCode": "CORE",
  "event": "created",
  "metrics": { "progress": 0.2 },
  "users": [
    { "email": "user1@demo.local", "name": "User One" }
  ]
}
```

- `event = created`: se crea/actualiza un `Cohort` y se matriculan los usuarios en los cursos de la audiencia.
- `event = result`: se actualiza el progreso (`metrics.progress`).
- `event = completed`: se marca la inscripción como `COMPLETED`.

Ejemplo `curl`:

```bash
curl -X POST http://localhost:3000/api/hooks/phishing \
  -H "Content-Type: application/json" \
  -d '{
    "tenantSlug": "demo",
    "campaignId": "phish-2024-07",
    "audienceCode": "CORE",
    "event": "created",
    "users": [
      { "email": "employee@demo.local", "name": "Employee" }
    ]
  }'
```

## Scripts disponibles

- `npm run dev` – Next.js en modo desarrollo.
- `npm run build` / `npm start` – build y ejecución en producción.
- `npm run db:push` – aplicar el schema en la base de datos.
- `npm run db:migrate` – ejecutar migraciones (deploy).
- `npm run db:seed` – poblar datos demo (`prisma/seed.ts`).

## Próximos pasos sugeridos

- Añadir pruebas E2E (Playwright/Cypress) para el flujo de matriculación.
- Conectar un CDN para servir videos e imágenes de branding.
- Gestionar notificaciones transaccionales (emails de curso, recordatorios de phishing).
