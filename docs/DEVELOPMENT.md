# Development Guide

How to set up, build features, change the database, test, and ship code in the
Free POS API. Read this before your first pull request.

Related docs: [SECURITY.md](SECURITY.md) (OWASP controls, pre-prod checklist) ·
[DATABASE.md](DATABASE.md) (schema conventions, soft delete, migrations) ·
[CLAUDE.md](../CLAUDE.md) (project rules and playbooks).

---

## 1. Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 24.x (CI uses 24.22.0) | `engines.node >= 24` |
| pnpm | 12.23.0 | via `corepack enable` (pinned in `packageManager`) |
| Docker + Compose | recent | local PostgreSQL 17 |
| jq | any | only for the curl examples |

## 2. First-time setup

```bash
corepack enable
pnpm install                 # also runs `prisma generate`
cp .env.example .env         # replace every placeholder (see below)
pnpm db:up                   # Postgres on localhost:5433 + free_pos_test database
pnpm prisma:migrate:deploy   # create tables
pnpm prisma:seed             # optional: dev user, prints a generated password once
pnpm start:dev               # http://localhost:3000, docs at http://localhost:3000/docs
```

Generate the secrets in `.env`:

```bash
openssl rand -hex 32         # each MOBILE_API_KEYS entry
openssl rand -base64 48      # JWT_ACCESS_SECRET
```

The app validates every variable at boot. If one is missing or invalid it stops
with `Invalid environment configuration:` and the list of problems.

> Port 5433 is used on the host so the Docker Postgres does not clash with a
> locally installed one. Change it with `POSTGRES_PORT` and update `DATABASE_URL`.

## 3. Daily workflow

```bash
pnpm db:up                   # if the container is stopped
pnpm start:dev               # watch mode
```

1. Pull `main`, create a branch: `git checkout -b feature/<name>`.
2. Make the change (sections 5–8).
3. Try it in Swagger (`/docs`, basic auth, then **Authorize** with the API key
   and a bearer token from `POST /auth/login`) or with curl.
4. Run the quality gate:

   ```bash
   pnpm format && pnpm lint && pnpm build && pnpm test && pnpm test:e2e
   ```

5. Commit small, focused steps; open a pull request; merge when CI is green.

### Script reference

| Script | What it does |
| --- | --- |
| `pnpm start:dev` | run with watch (pretty logs in development) |
| `pnpm build` | `prisma generate` + `nest build` to `dist/` |
| `pnpm start:prod` | run the compiled app (`node dist/main.js`) |
| `pnpm lint` | oxlint with type-aware rules (`no-explicit-any`, floating promises) |
| `pnpm format` | prettier on `src`, `test`, `prisma` |
| `pnpm test` / `test:watch` / `test:cov` | unit tests (`src/**/*.spec.ts`) |
| `pnpm test:e2e` | e2e tests (`test/*.e2e-spec.ts`) against `free_pos_test` |
| `pnpm db:up` / `db:down` | start / stop the dev Postgres |
| `pnpm prisma:migrate:dev` | create + apply migrations (local only) |
| `pnpm prisma:migrate:deploy` | apply committed migrations (CI / prod) |
| `pnpm prisma:migrate:status` | show pending migrations |
| `pnpm prisma:generate` | regenerate the Prisma client |
| `pnpm prisma:studio` | browse the database in a UI |
| `pnpm prisma:seed` | seed the dev user (refuses in production) |

## 4. How the code is organized

```
src/
├── main.ts / app.setup.ts / app.module.ts   bootstrap, HTTP setup, global wiring
├── config/          typed config + env validation (one file per concern)
├── common/          cross-cutting: decorators, guards, filters, interceptors, DTOs
├── prisma/          PrismaService (single client) + soft-delete extension
├── health/          /health
├── generated/       Prisma client — GENERATED, never edit
└── modules/<feature>/
    ├── <feature>.module.ts
    ├── <feature>.controller.ts     HTTP only: routes, validation, Swagger, status codes
    ├── <feature>.service.ts        business rules, ownership checks
    ├── <feature>.repository.ts     Prisma queries only
    ├── <feature>.access-policy.ts  (when records belong to a user)
    └── dto/                        create, update, response
```

### Request lifecycle

```
requireHttps → helmet → CORS → body limit → request id/logging
→ ThrottlerGuard → ApiKeyGuard → JwtAuthGuard → RolesGuard
→ ValidationPipe → TimeoutInterceptor → Controller → Service → Repository → Prisma
errors → PrismaExceptionFilter / AllExceptionsFilter (generic body + requestId)
```

### Access decorators

Every route is closed by default. Pick the least open option:

| Decorator | Needs API key / allowed Origin | Needs JWT | Use for |
| --- | --- | --- | --- |
| _(none)_ | yes | yes | almost everything |
| `@Roles(Role.ADMIN)` | yes | yes + role | admin-only routes |
| `@Anonymous()` | yes | no | sign-in, sign-up, token refresh |
| `@Public()` | no | no | `/health` only — needs a review comment |

Get the caller with `@CurrentUser() actor: AuthenticatedUser`. Never trust an id
from the URL or body alone: check ownership in the service (see
`src/modules/users/users.access-policy.ts`).

## 5. Coding rules

These are enforced in review (full list in CLAUDE.md):

- **Strict types, no `any`.** Use Prisma types (`Prisma.UserCreateInput`,
  `Prisma.UserGetPayload<…>`).
- **Collections over loops:** `map`, `filter`, `some`, `reduce`, `flatMap`.
  No `for` / `while`.
- **One responsibility per file.** Thin controllers, logic in services, queries in
  repositories.
- **Never pass a request body to Prisma.** Map DTO fields explicitly.
- **Never return entities.** Build a response DTO from an allowlist
  (`UserResponseDto.fromEntity`) and `omit` secrets in the repository.
- **ESM imports:** relative imports end in `.js`
  (`import { UsersService } from './users.service.js'`).
- **Never `import type` a class you inject.** DI needs the runtime class; a
  type-only import makes the app fail with `Nest can't resolve dependencies`.
- **Optional fields:** use `@ValidateIf((_, v) => v !== undefined)`, not
  `@IsOptional()`, when `null` must be rejected.
- **`@Post()` that creates nothing** (login, actions) needs `@HttpCode(200)`.
- **Logging:** `private readonly logger = new Logger(X.name)` and structured
  objects (`this.logger.warn({ msg, userId })`). Never log secrets, tokens,
  passwords or emails; never interpolate them into the message string.

## 6. Adding a feature module

Example: `products`.

1. **Schema** — add the model (section 7), migrate, `pnpm prisma:generate`.
2. **Files** — create `src/modules/products/` with module, controller, service,
   repository and `dto/`. Copy the shape of `src/modules/users/`.
3. **Repository** — inject `PrismaService`, query through `this.prisma.client`
   (soft-delete aware). Return typed payloads.

   ```ts
   @Injectable()
   export class ProductsRepository {
     constructor(private readonly prisma: PrismaService) {}

     findPage({ skip, take }: PageRequest): Promise<[Product[], number]> {
       return this.prisma.client.$transaction([
         this.prisma.client.product.findMany({ skip, take, orderBy: { createdAt: 'desc' } }),
         this.prisma.client.product.count(),
       ]);
     }
   }
   ```

4. **DTOs** — class-validator rules on every field: types, `@MaxLength`,
   `@Transform` trim. Response DTO with a static `fromEntity`.
5. **Service** — business rules; call the access policy before touching data
   that belongs to a user; return response DTOs; use `toPaginated` for lists.
6. **Controller** — `@ApiTags`, `@ApiOperation`, `@ApiResponse`-style decorators on
   every route, `ParseUUIDPipe({ version: '4' })` on ids, `PaginationQueryDto`
   for lists, access decorators from section 4.
7. **Register** `ProductsModule` in `src/app.module.ts` `imports`; export only what
   other modules need.
8. **Tests** — `products.service.spec.ts` (mocked repository: happy path, not
   found, conflict, forbidden) and `products.controller.spec.ts`; an e2e spec in
   `test/` for the main routes and their errors.
9. **Security review** — walk the checklist in section 11.

## 7. Changing the database

Full conventions: [DATABASE.md](DATABASE.md). Short version:

```bash
# 1. Edit prisma/schema.prisma
#    - @@map("snake_plural") on the model, @map("snake_case") on multi-word fields
#    - id String @id @default(uuid()) @db.Uuid
#    - created_at / updated_at / deleted_at base columns + @@index([deletedAt])
# 2. Create the migration without applying it
pnpm prisma:migrate:dev --name add_price_to_products --create-only
# 3. Review prisma/migrations/<timestamp>_add_price_to_products/migration.sql
#    Watch for: DROP, type changes, NOT NULL without DEFAULT, renames (DROP+ADD)
# 4. Apply + regenerate
pnpm prisma:migrate:dev
pnpm prisma:generate
# 5. New model with deleted_at? Add it to SOFT_DELETE_MODELS in
#    src/prisma/extensions/soft-delete.extension.ts
# 6. Update DTOs, response DTOs and Swagger docs
```

Name migrations `<verb>_<noun>_<table>`: `create_products_table`,
`add_price_to_products`, `drop_legacy_code_from_orders`.

**Never** edit `src/generated/prisma/*`, and never edit a migration that has
already been applied anywhere: write a new one. Commit the schema and the
migration together.

Raw SQL is allowed only as tagged templates (`$queryRaw\`… ${value}\``). CI fails on
`$queryRawUnsafe` / `$executeRawUnsafe`.

## 8. Adding configuration

1. Add the variable to `src/config/env.validation.ts` with validators and a
   default if it is optional. Add a deployed-environment rule if production
   needs a stricter value.
2. Expose it in the matching `src/config/*.config.ts` (`registerAs`), parsing the
   raw string with `env.parsers.ts`.
3. Inject it typed: `@Inject(appConfig.KEY) private readonly config: AppConfig`.
   Don't read `process.env` outside `src/config/`.
4. Add it to `.env.example`, `.env.staging.example`, `.env.production.example`
   with placeholders. Never commit real secrets.
5. If e2e tests need it, add it to `test/test-env.ts`.

Other modules' `forRoot()` options must use `forRootAsync({ inject: [...] })` so
they read validated config instead of raw `process.env`.

## 9. Testing

| Kind | Location | Runs with | Purpose |
| --- | --- | --- | --- |
| Unit | next to the code, `*.spec.ts` | `pnpm test` | services with mocked repositories, guards, policies, pure helpers |
| E2E | `test/*.e2e-spec.ts` | `pnpm test:e2e` | the real app (same `configureApp` as production) against `free_pos_test` |

- E2E needs `pnpm db:up`. The global setup runs `prisma migrate deploy` on the
  test database automatically; each suite calls `resetDatabase(app)`.
- Helpers in `test/`: `createTestApp(customize?)`, `registerAccount(app, email, role?)`,
  `asAccount(request, account)` (sets API key + bearer token).
- Override config in a test with
  `createTestApp((b) => b.overrideProvider(throttlerConfig.KEY).useValue({...}))`.
- Use `vi.fn()` / `vi.spyOn()` (Vitest, not Jest) and `it.each` tables instead of
  loops.
- Assert what the client sees: exact status codes, body fields, headers. For
  every new route test at least the success case, 401/403, validation 400, and
  404/409 where they apply.

Run one file or one test:

```bash
pnpm exec vitest run src/modules/users/users.service.spec.ts
pnpm exec vitest run --config ./vitest.config.e2e.ts test/auth.e2e-spec.ts -t "rotation"
```

## 10. Git, pull requests and CI

- Branches: `feature/<name>`, `fix/<name>`, `chore/<name>` off `main`.
- Commit messages: imperative and specific (`Add price to products`).
- Never commit `.env`, secrets or `src/generated/`. Do commit `pnpm-lock.yaml`.
- PR description: what changed, why, migrations included (yes/no), how it was
  tested, any security impact.

CI (`.github/workflows/ci.yml`) runs on every PR: frozen-lockfile install,
`pnpm audit --audit-level=high`, unsafe raw SQL check, lint, build, unit tests,
e2e tests, migration drift check, Docker build. Merge only when green.

Dependencies: Dependabot opens weekly PRs. Keep `prisma`, `@prisma/client` and
`@prisma/adapter-pg` on the same version. A new package with an install script
must be approved explicitly (`pnpm approve-builds <pkg>`; it lands in
`pnpm-workspace.yaml`) — approve only what genuinely needs it.

## 11. Before you open a PR

- [ ] Route is protected by default; `@Anonymous` / `@Public` only on purpose
- [ ] Ownership check in the service for user-owned data (no IDOR)
- [ ] DTOs validate every field (types, lengths, trim); no unknown fields accepted
- [ ] Response DTO excludes secrets and internal columns
- [ ] Lists paginated with the 100-item cap
- [ ] Credential-like endpoints marked `@AuthThrottle()`
- [ ] No secrets or personal data in logs
- [ ] Migration reviewed; client regenerated; DTOs + Swagger updated
- [ ] Unit + e2e tests added; `pnpm lint && pnpm build && pnpm test && pnpm test:e2e` pass

## 12. Releasing

```bash
docker build -t free-pos-api:<version> .
docker run --env-file <env> free-pos-api:<version> migrate   # release step, once
docker run --env-file <env> -p 3000:3000 free-pos-api:<version>
```

- Migrations run as a separate step (`migrate` command) before rolling out new
  instances. `RUN_MIGRATIONS=true` is only for single-instance deployments.
- Staging/production need `TRUST_PROXY >= 1`, `https://` origins, a ≥ 43-char JWT
  secret, and refuse plain HTTP. Check the pre-production list in
  [SECURITY.md](SECURITY.md) for the first deploy.

## 13. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `Invalid environment configuration: …` at boot | A variable is missing or invalid; the message lists which. Compare with `.env.example`. |
| `Nest can't resolve dependencies of X (?)` | Provider not in the module's `providers`/imports, or the class was imported with `import type`. |
| `Cannot find module '…/foo'` at runtime | Relative import missing the `.js` suffix. |
| TypeScript errors about Prisma fields that exist in the schema | Stale client: `pnpm prisma:generate`. |
| `Can't reach database server at localhost:5433` | `pnpm db:up`; check `docker compose ps`. |
| `ERR_PNPM_IGNORED_BUILDS` on install | A new dependency has an install script. Review it, then `pnpm approve-builds <pkg>` (or `'!<pkg>'` to deny). |
| `prisma migrate dev` wants to reset the database | Drift between migrations and the DB (a migration was edited or the DB changed by hand). Locally, accept the reset; never run `migrate dev` against shared databases. |
| e2e tests fail with 429 | A suite exceeded the auth rate limit; keep `AUTH_THROTTLE_LIMIT` high in `test/test-env.ts` or override the throttler config in that suite. |
| 401 on every request in the browser | Origin not in `CORS_ALLOWED_ORIGINS` (exact scheme, host and port), or missing bearer token. |
| 403 `HTTPS is required` | `NODE_ENV` is staging/production and the request came over HTTP, or `TRUST_PROXY` doesn't match the proxy setup. |
