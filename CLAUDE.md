# CLAUDE.md — NestJS Foundation (Middleware, Swagger, Prisma, OWASP)

You are a senior NestJS engineer. Build this project in **three phases, in order**. Finish each phase completely (code + verification) before starting the next.

## Stack

- NestJS (TypeScript, strict mode), pnpm (adapt if the lockfile says otherwise)
- PostgreSQL
- Prisma (latest stable). Follow the official Prisma docs for current requirements (generator, `prisma.config.ts`, driver adapter) instead of relying on older conventions.
- Feature-based modular structure

## Code Rules (apply to every phase)

- Clean, modular code. One responsibility per file. SOLID.
- Strict typing. No `any`. Use Prisma-generated types (`Prisma.UserCreateInput`, etc.).
- Prefer collection methods (`map`, `filter`, `some`, `reduce`, `flatMap`) over explicit `for` / `while` loops.
- Provide COMPLETE files, never partial snippets. Show the full path above each file.
- Thin controllers (routing, validation, response shaping). Business logic in services. Prisma queries in repositories.

## Target Structure

```
src/
├── main.ts
├── app.module.ts
├── config/
│   ├── app.config.ts
│   ├── database.config.ts
│   ├── security.config.ts
│   ├── swagger.config.ts
│   ├── throttler.config.ts
│   ├── logger.config.ts
│   └── env.validation.ts
├── common/
│   ├── decorators/          (public.decorator.ts)
│   ├── dto/                 (pagination.dto.ts)
│   ├── filters/             (all-exceptions.filter.ts, prisma-exception.filter.ts)
│   ├── guards/              (api-key.guard.ts)
│   └── interceptors/
├── prisma/
│   ├── prisma.module.ts     (@Global)
│   ├── prisma.service.ts
│   └── extensions/          (soft-delete.extension.ts)
├── health/
│   └── health.controller.ts (@Public)
└── modules/
    └── users/
        ├── users.module.ts
        ├── users.controller.ts
        ├── users.service.ts
        ├── users.repository.ts
        └── dto/             (create-user.dto.ts, update-user.dto.ts, user-response.dto.ts)
prisma/
├── schema.prisma
├── migrations/
└── seed.ts
test/
```

---

## PHASE 1: App Foundation (Config, Access Control, Swagger)

### 1.1 Config

- Use `@nestjs/config` with typed config files and env validation (Joi or class-validator). Fail fast on missing or invalid env vars.
- Env vars: `PORT`, `NODE_ENV`, `MOBILE_API_KEYS` (comma-separated, supports rotation), `CORS_ALLOWED_ORIGINS` (comma-separated), `SWAGGER_ENABLED`, `SWAGGER_USER`, `SWAGGER_PASSWORD`, `DATABASE_URL`.
- Provide `.env` and `.env.example`. `.env` must be in `.gitignore`.

### 1.2 Access Control (mobile vs web)

- **Web**: enable CORS in `main.ts` with an origin allowlist from `CORS_ALLOWED_ORIGINS` (credentials, methods, allowed headers including `x-api-key`). Reject unknown origins. Never use `*` with credentials.
- **Mobile**: a global `ApiKeyGuard` validating the `x-api-key` header against `MOBILE_API_KEYS`.
  - Use timing-safe comparison (`crypto.timingSafeEqual`).
  - Logic: requests from an allowed web Origin pass; requests with no or unknown Origin must send a valid API key, otherwise respond 401.
  - Add a `@Public()` decorator (using `Reflector`) to bypass the guard for routes like `/health`.
  - Compare keys against a collection (`Set` / `.some`), no manual loops.
- Add a code comment explaining that CORS is browser-only protection and does not secure non-browser clients, which is why mobile uses an API key. Also note that a key embedded in a mobile app can be extracted, so it is a basic gate, not user authentication.
- Add `helmet`, a global `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `transform`), and a `/health` endpoint marked `@Public()`.

### 1.3 Swagger

- Configure `@nestjs/swagger` at `/docs`, wrapped in `setupSwagger()` in `src/config/swagger.config.ts`.
- Add `addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'api-key')` and apply `@ApiSecurity('api-key')` globally so "Authorize" works in the UI.
- Protect `/docs` with basic auth, or disable it when `SWAGGER_ENABLED=false` / in production.
- `/docs` must be excluded from the `ApiKeyGuard`.
- Enable the Nest CLI Swagger plugin in `nest-cli.json` so DTOs are documented automatically.

### Phase 1 Verification

Provide curl examples for:
- No key → 401
- Valid key → 200
- Allowed Origin → 200 with CORS headers
- Disallowed Origin → blocked
- `/health` is public
- `/docs` loads (with basic auth)

---

## PHASE 2: Database (PostgreSQL + Prisma + Migrations)

### 2.1 Install & Init

- Install `prisma` (dev), `@prisma/client`, and any PostgreSQL adapter the current Prisma version requires.
- Run `prisma init` with a PostgreSQL datasource.
- Create `PrismaModule` (`@Global`) and `PrismaService` (connect/disconnect lifecycle, shutdown hooks).

### 2.2 Naming and Base Columns (strict rules)

- ALL table names and column names must be **snake_case** in the database.
- Use `@@map("users")` for tables and `@map("snake_case")` for every multi-word column, keeping camelCase fields in the Prisma client.
- Every table includes these by default:
  - `created_at` TIMESTAMP(3) NOT NULL DEFAULT now()
  - `updated_at` TIMESTAMP(3) NOT NULL (`@updatedAt`)
  - `deleted_at` TIMESTAMP(3) NULL (soft delete)
- Document this as a reusable convention that every future model must copy.

### 2.3 User Table (first model only)

- Model `User` → table `users`:
  - `id` (UUID, default `uuid()`)
  - `email` (unique)
  - `password_hash`
  - `first_name`, `last_name`
  - `phone` (optional)
  - `is_active` (default `true`)
  - plus the 3 base columns
- Add an index on `deleted_at` and a unique index on `email`.

### 2.4 Soft Delete

Implement with a Prisma Client extension (`$extends`) that:
- Converts `delete` / `deleteMany` into updates setting `deleted_at`.
- Automatically filters `deleted_at: null` on `findMany`, `findFirst`, `findUnique`, `count`.
- Provides an explicit way to include deleted records when needed.

### 2.5 Migrations Workflow

- Create the initial migration named `create_users_table`.
- Show how to later ALTER a table: edit schema → `prisma migrate dev --name add_column_x_to_users` → review the generated SQL before committing.
- Add `package.json` scripts: `prisma:generate`, `prisma:migrate:dev`, `prisma:migrate:deploy`, `prisma:migrate:status`, `prisma:studio`.
- Explain `migrate dev` (local only, may reset the DB) vs `migrate deploy` (CI/CD and production, applies pending migrations only).

### 2.6 Users Module (reference implementation)

- Files: `users.module.ts`, controller, service, repository, `dto/` (create, update, response).
- Full CRUD with pagination returning `{ data, meta }`.
- Prisma exception filter: `P2002` → 409, `P2025` → 404.
- Swagger decorators on all endpoints (`@ApiTags`, `@ApiOperation`, `@ApiResponse`).
- Never return `password_hash` (response DTO / `@Exclude`).

### 2.7 Docker

- `docker-compose.yml` with PostgreSQL for local dev (volume + healthcheck).
- Show where `prisma migrate deploy` fits in the production Dockerfile/entrypoint.

### Phase 2 Verification

- Run migration, generate client, start app, and test CRUD with curl.
- Confirm table and column names are snake_case in the database.

---

## PHASE 3: Security Hardening (OWASP)

Follow the current OWASP Top 10 and OWASP API Security Top 10. Map each control to the file that implements it.

### 3.1 Broken Access Control

- Deny by default: global guards (`ApiKeyGuard`, then `JwtAuthGuard` and `RolesGuard` when auth is added). Only `@Public()` routes are open.
- Object-level authorization: users can only read/update their own records (prevent IDOR). Never trust client-supplied IDs without an ownership check.
- Use UUIDs, not sequential IDs, for public identifiers.
- Block mass assignment: `ValidationPipe` with `whitelist` and `forbidNonWhitelisted`, explicit DTOs, never pass `req.body` directly to Prisma.

### 3.2 Cryptographic Failures

- Hash passwords with argon2id (or bcrypt cost >= 12). Never log or return `password_hash`.
- Enforce HTTPS in production, HSTS via helmet, secrets only from env.
- Constant-time comparison for API keys.

### 3.3 Injection

- Use the Prisma query API only. If `$queryRaw` is needed, use tagged templates (parameterized). Never `$queryRawUnsafe` with string concatenation.
- Validate and sanitize all input (class-validator, `@Transform` trim, max lengths, strict types for query/params).

### 3.4 Insecure Design / Security Misconfiguration

- helmet with a strict CSP, `x-powered-by` disabled, CORS allowlist only.
- Swagger disabled or basic-auth protected in production.
- Separate configs for dev/staging/prod.
- Global exception filter: never leak stack traces, SQL errors, or Prisma internals (generic message + correlation ID).
- Request body size limits.

### 3.5 Rate Limiting and Resource Consumption

- `@nestjs/throttler` global limits, stricter on login, register, and password reset.
- Pagination: enforce a default and a max `take` (e.g. 100).
- Request timeouts and payload limits.

### 3.6 Authentication Failures

- Short-lived access tokens + refresh token rotation (hashed refresh tokens stored in DB).
- Login lockout or throttling, generic error messages ("invalid credentials"), no user enumeration.
- Password policy validation in the DTO.

### 3.7 Vulnerable and Outdated Components / Supply Chain

- Commit the lockfile, run `pnpm audit` in CI, enable Dependabot/Renovate.
- Pin Node and base image versions in the Dockerfile. Run as a non-root user.

### 3.8 Logging and Monitoring

- Structured logging (`nestjs-pino` or pino) with a request ID.
- Log auth failures, 401/403, and rate-limit hits.
- Redact `authorization`, `x-api-key`, `password`, and tokens from logs.

### 3.9 SSRF

- If any endpoint fetches user-supplied URLs, use an allowlist and block private IP ranges.

### Phase 3 Deliverables

- `throttler.config.ts`, `all-exceptions.filter.ts`, `logger.config.ts` (with redaction), `security.config.ts` (helmet).
- An **OWASP mapping** table: control → OWASP category → implementing file.
- A pre-production security checklist.

---

## Skills (reusable playbooks)

Use these skills whenever a task matches. If `.claude/skills/<skill-name>/SKILL.md` exists, read it first and follow it. Otherwise follow the steps below. Never skip a skill because the task looks small.

### 1. `nestjs-module-scaffold`
**Use when:** adding a new feature module (orders, products, etc.).
1. Create `src/modules/<name>/` with `module`, `controller`, `service`, `repository`, and `dto/` (create, update, response).
2. Register the module in `AppModule`; export only what other modules need.
3. Add Swagger decorators (`@ApiTags`, `@ApiOperation`, `@ApiResponse`) to every endpoint.
4. Use UUID ids, pagination `{ data, meta }` with a max `take`, and ownership checks where data belongs to a user.
5. Add `*.spec.ts` files next to the service and controller.

### 2. `prisma-migration`
**Use when:** creating or altering any table or column.
1. Edit `prisma/schema.prisma` using `@@map` / `@map` so all table and column names are snake_case.
2. Every new model includes `created_at`, `updated_at`, `deleted_at`.
3. Run `pnpm prisma:migrate:dev --name <verb_noun_table>` (e.g. `add_phone_to_users`).
4. Review the generated SQL. Flag destructive changes (drops, type changes, NOT NULL on existing data) before applying.
5. Never edit a migration that has already been applied. Create a new one.
6. Run `pnpm prisma:generate`, then update DTOs, response DTOs, and Swagger docs.

### 3. `env-and-config`
**Use when:** adding any new environment variable or setting.
1. Add it to `env.validation.ts` (fail fast if missing or invalid).
2. Expose it through a typed config file in `src/config/`.
3. Add it to `.env.example` with a safe placeholder. Never commit real secrets.

### 4. `api-security-review`
**Use when:** finishing an endpoint, a module, or a phase.
1. Check the work against every Phase 3 control (access control, IDOR, mass assignment, injection, rate limiting, logging redaction, error leakage).
2. Confirm the route is protected by default and `@Public()` is used only on purpose.
3. Report findings as a table: severity, OWASP category, file, fix. Apply the fixes.

### 5. `test-writer`
**Use when:** adding or changing logic.
1. Unit tests for services with a mocked repository (happy path, not found, conflict).
2. E2E tests in `test/` for guards: no key → 401, valid key → 200, allowed origin, disallowed origin, `@Public()` routes.
3. Soft delete test: deleted rows are hidden by default and visible only when explicitly included.
4. Use collection-based helpers (`it.each`, `map`) instead of loops in tests.

### 6. `code-quality-review`
**Use when:** before presenting final code.
1. Replace explicit loops with `map`, `filter`, `some`, `reduce`, `flatMap`.
2. Remove `any`, dead code, and files with more than one responsibility.
3. Confirm every file is complete (no placeholders like `// ...rest`).
4. Run `pnpm lint`, `pnpm build`, and `pnpm test`. Fix failures before reporting done.

### 7. `docker-deploy`
**Use when:** touching Docker, CI/CD, or deployment.
1. Pin Node and base image versions, multi-stage build, run as non-root.
2. Run `prisma migrate deploy` (never `migrate dev`) in the entrypoint or CI step.
3. Add a healthcheck using `/health`.
4. Run `pnpm audit` in CI.

### Skill file template (optional)
To make a skill reusable, save it as `.claude/skills/<skill-name>/SKILL.md`:

```md
---
name: prisma-migration
description: Use when creating or altering database tables or columns with Prisma migrations
---

<steps from the skill above>
```

## Output Format

1. Folder structure tree.
2. Commands to run, in order (Phase 1, Phase 2, Phase 3).
3. Every file in full, with its path.
4. Verification steps per phase (curl for Phase 1, migrate + CRUD for Phase 2, security checks for Phase 3).
5. Short list of pitfalls (API key rotation, `.env` not committed, regenerating the Prisma client after schema changes, connection pooling, transactions).
