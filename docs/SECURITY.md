# Security

Controls follow the **OWASP Top 10 (2021)** and the **OWASP API Security Top 10 (2023)**.
Every control below names the file that implements it and the test that proves it.

## Request pipeline

Every request passes these layers in order. Anything not explicitly opened is denied.

```
Express:  requireHttps → helmet → CORS → body-parser (size limit) → pino-http (request id)
Nest:     ThrottlerGuard → ApiKeyGuard → JwtAuthGuard → RolesGuard
          → ValidationPipe → TimeoutInterceptor → controller → service (ownership check) → repository
Errors:   PrismaExceptionFilter (P2002/P2025/…) → AllExceptionsFilter (generic body + requestId)
```

| Decorator      | ApiKeyGuard | JwtAuthGuard | Used on                                   |
| -------------- | ----------- | ------------ | ----------------------------------------- |
| _(none)_       | yes         | yes          | everything by default                     |
| `@Anonymous()` | yes         | skipped      | `/auth/*`, `GET /`                        |
| `@Public()`    | skipped     | skipped      | `/health` only                            |

`/docs` is served by Swagger outside Nest's router: it never reaches the guards and is protected by HTTP basic auth instead (and is off by default in production).

## OWASP mapping

| Control | OWASP | Implementing file(s) | Verified by |
| --- | --- | --- | --- |
| Deny by default: global guards, only `@Public()` / `@Anonymous()` open | A01 · API5 | `src/app.module.ts`, `src/common/auth/route-access.ts` | `test/access-control.e2e-spec.ts`, `test/users.e2e-spec.ts` |
| Mobile gate: API key, constant-time compare, multi-key rotation | A01 · API2 | `src/common/guards/api-key.guard.ts`, `src/common/security/api-key-matcher.ts` | `api-key-matcher.spec.ts`, `access-control.e2e-spec.ts` |
| CORS allowlist, no `*` with credentials, wildcards rejected at boot | A05 · API8 | `src/config/security.config.ts`, `src/config/env.validation.ts` | `access-control.e2e-spec.ts` |
| User authentication: HS256 JWT, pinned alg/iss/aud, user reloaded per request | A07 · API2 | `src/modules/auth/guards/jwt-auth.guard.ts`, `src/modules/auth/token.service.ts` | `jwt-auth.guard.spec.ts`, `token.service.spec.ts` (alg=none, foreign key/iss/aud) |
| Role checks (`@Roles(ADMIN)`) | A01 · API5 | `src/common/guards/roles.guard.ts`, `src/common/decorators/roles.decorator.ts` | `roles.guard.spec.ts`, `users.e2e-spec.ts` |
| Object-level authorization (no IDOR/BOLA): self or admin | A01 · API1 | `src/modules/users/users.access-policy.ts`, `users.service.ts` | `users.service.spec.ts`, `users.e2e-spec.ts` (403 on other user's id) |
| UUID v4 public ids, `ParseUUIDPipe` | A01 · API1 | `prisma/schema.prisma`, `users.controller.ts` | `users.e2e-spec.ts` |
| Mass-assignment block: whitelist + forbidNonWhitelisted, explicit DTO → Prisma mapping | A08 · API3 | `src/app.setup.ts`, `modules/users/dto/*`, `users.service.ts` | `users.e2e-spec.ts` (role / isActive / passwordHash rejected) |
| Response allowlist: never `password_hash`, lockout fields | A02 · API3 | `users.repository.ts` (`omit`), `dto/user-response.dto.ts` | `users.e2e-spec.ts` |
| Password hashing: argon2id (64 MiB, t=3), auto-rehash on login | A02 | `src/common/security/password-hasher.service.ts` | `users.e2e-spec.ts`, `auth.service.spec.ts` |
| Password policy (12–128 chars, upper/lower/digit) | A07 | `modules/users/dto/create-user.dto.ts` | `auth.e2e-spec.ts` |
| Short-lived access tokens (15 min, max 60 by config) | A07 · API2 | `src/config/auth.config.ts`, `env.validation.ts` | `env.validation.spec.ts` |
| Refresh tokens: 256-bit opaque, SHA-256 hash stored, rotation, reuse → family revoked, atomic consume | A07 · API2 | `modules/auth/auth.service.ts`, `refresh-token.repository.ts`, `prisma/schema.prisma` | `auth.service.spec.ts`, `auth.e2e-spec.ts` |
| Login lockout (N failures → temporary lock), generic "Invalid credentials", dummy-hash timing | A07 · API2 | `modules/auth/auth.service.ts`, `account-lockout.policy.ts` | `auth.service.spec.ts`, `auth.e2e-spec.ts` |
| Rate limits: global per IP+route, strict `auth` budget on login/register/refresh | A04 · API4 | `src/config/throttler.config.ts`, `common/decorators/auth-throttle.decorator.ts` | `security.e2e-spec.ts` (429 + `Retry-After-auth`) |
| Pagination: default 20, max 100 | API4 | `src/common/dto/pagination.dto.ts` | `users.e2e-spec.ts` |
| Body size limit (100 kb), request timeout, socket timeouts, DB `statement_timeout`, pool cap | API4 | `src/app.setup.ts`, `src/main.ts`, `common/interceptors/timeout.interceptor.ts`, `src/prisma/prisma.service.ts` | `security.e2e-spec.ts` (413) |
| Injection: Prisma query API only; raw SQL only as tagged templates; CI forbids `*Unsafe` | A03 | all repositories, `.github/workflows/ci.yml` | CI step "Forbid unsafe raw SQL" |
| Input sanitation: trim, lowercase email, max lengths, E.164 phone, strict query types | A03 | `modules/*/dto/*`, `common/dto/pagination.dto.ts` | `users.e2e-spec.ts` |
| helmet: strict CSP, frame-ancestors none, no-referrer, CORP; `x-powered-by` off | A05 · API8 | `src/config/security.config.ts`, `src/app.setup.ts` | `security.e2e-spec.ts` |
| HTTPS enforced + HSTS (preload) in staging/production | A02 · API8 | `src/common/middleware/require-https.middleware.ts`, `security.config.ts` | `require-https.middleware.spec.ts` |
| Swagger: off by default in prod, basic auth when on, HTTPS-only when deployed | A05 · API9 | `src/config/swagger.config.ts` | `access-control.e2e-spec.ts` |
| Separate dev/staging/prod config + stricter boot rules when deployed | A05 · API8 | `src/config/env.validation.ts`, `.env*.example` | `env.validation.spec.ts` |
| Generic errors: no stack/SQL/Prisma detail, request id in body | A05 · API8 | `src/common/filters/all-exceptions.filter.ts`, `prisma-exception.filter.ts`, `error-response.ts` | `security.e2e-spec.ts` |
| Structured logs + request id (UUID only, anti log-injection) | A09 | `src/config/logger.config.ts` | `security.e2e-spec.ts` |
| Security events: 401/403/429, login failures, lockouts, token reuse | A09 | `all-exceptions.filter.ts`, `auth.service.ts`, `api-key.guard.ts`, `jwt-auth.guard.ts` | manual log check |
| Redaction: authorization, x-api-key, cookie, password, tokens, secrets | A09 | `src/config/logger.config.ts` | manual log check (0 secrets in output) |
| Lockfile committed, `pnpm audit` in CI, Dependabot, pinned overrides | A06 · API10 | `.github/workflows/ci.yml`, `.github/dependabot.yml`, `pnpm-workspace.yaml` | CI |
| Pinned Node / pnpm / Postgres images, multi-stage, non-root, healthcheck | A05 · A06 | `Dockerfile`, `docker-compose.yml` | `docker build` + smoke run |
| Build-script allowlist (only prisma, argon2, esbuild may run install scripts) | A08 | `pnpm-workspace.yaml` (`allowBuilds`) | `pnpm install` |
| SSRF: no endpoint fetches user-supplied URLs | A10 · API7 | n/a | see note below |

**SSRF note:** the API makes no outbound requests based on user input. Any future feature that does (webhooks, image-by-URL, OAuth discovery) must resolve the host, reject private / loopback / link-local / metadata ranges (`10/8`, `172.16/12`, `192.168/16`, `127/8`, `169.254/16`, `::1`, `fc00::/7`), allowlist schemes and hosts, disable redirects, and set a timeout.

## Security review findings (api-security-review)

Findings from the end-of-phase review. "Fixed" items were applied; "Accepted" items are inherent to the contract and documented.

| Severity | OWASP | File | Finding | Status / fix |
| --- | --- | --- | --- | --- |
| High | A01 · API1 | `modules/users/*` | Phase 2 CRUD let any API-key holder read/modify every user by id (IDOR) | **Fixed**: JWT auth + `UserAccessPolicy` (self or admin), `@Roles(ADMIN)` on list/create |
| High | A06 | `pnpm-lock.yaml` | `effect@3.20.0` (via `prisma › @prisma/config`) ReDoS, GHSA-7589-6fvf-x4pw | **Fixed**: `overrides.effect: 3.22.5` in `pnpm-workspace.yaml`; audit clean |
| Medium | A02 · API8 | `config/swagger.config.ts` | Swagger is mounted before Nest middleware, so `/docs` + basic-auth credentials were reachable over plain HTTP in staging | **Fixed**: `requireHttps` is the first Express middleware |
| Medium | A05 | `common/filters/all-exceptions.filter.ts` | Malformed JSON echoed the parser's message (`Unexpected token …`) | **Fixed**: body-parser causes mapped to generic 400 / 413 |
| Medium | A01 · API2 | `common/guards/api-key.guard.ts` | Contracted rule "allowed Origin passes without key": a non-browser client can forge `Origin` and reach `@Anonymous()` routes (login/register/refresh) without an API key | **Accepted** (contract). User data still needs a JWT; auth routes are rate limited. Comment in the guard |
| Medium | A07 · API2 | `modules/auth/auth.controller.ts` | `POST /auth/register` answers 409 for a taken email, which allows enumeration | **Accepted** (contract: P2002 → 409). Mitigated by the strict `auth` rate limit. Long term: email-verification flow with a uniform response |
| Low | A07 | `modules/auth/account-lockout.policy.ts` | Lockout can be triggered by anyone who knows an email (targeted DoS) | **Accepted**: lock is temporary (15 min) and resets on success |
| Low | API4 | `config/throttler.config.ts` | Throttle counters live in process memory | **Accepted** for one instance. Use Redis storage before scaling out |
| Low | API4 | `health/health.controller.ts` | Liveness probe was subject to the global rate limit | **Fixed**: `@SkipThrottle()` |
| Low | A07 | `modules/auth/token.service.ts` | Access tokens stay valid until expiry after logout | **Accepted**: 15 min TTL; user reloaded per request, so deleted/deactivated users lose access at once |
| Info | A02 | `config/auth.config.ts` | Single JWT secret; rotation forces re-login | Documented (pitfalls) |

## Pre-production checklist

**Configuration & secrets**
- [ ] `NODE_ENV=production`; the app boots (deployed-environment rules pass)
- [ ] All secrets come from a secret manager; no `.env` in the image (`.dockerignore`) or repository
- [ ] `JWT_ACCESS_SECRET` ≥ 43 chars, unique per environment (`openssl rand -base64 48`)
- [ ] `MOBILE_API_KEYS` are fresh random 32+ char keys; rotation runbook written down
- [ ] `CORS_ALLOWED_ORIGINS` lists only the real `https://` front-end origins
- [ ] `SWAGGER_ENABLED=false` (or basic auth with a ≥ 20-char password, never public)
- [ ] `TRUST_PROXY` equals the real number of proxy hops (check `req.ip` in logs)

**Transport**
- [ ] TLS terminated at the load balancer; HTTP → HTTPS handled there; app rejects plain HTTP
- [ ] HSTS header present; domain submitted for preload only once every subdomain is HTTPS
- [ ] `DATABASE_URL` uses `sslmode=require` (or `verify-full`)

**Database**
- [ ] `prisma migrate deploy` runs as a release step (`docker run <image> migrate`), never `migrate dev`
- [ ] App DB user has DML rights only; a separate migration user owns DDL
- [ ] `instances × DATABASE_POOL_MAX` < Postgres `max_connections` (or use PgBouncer)
- [ ] Backups + point-in-time recovery enabled and a restore tested

**Abuse protection**
- [ ] Rate-limit storage shared (Redis) if more than one instance
- [ ] WAF / LB-level rate limiting for volumetric attacks
- [ ] Alerts on spikes of 401 / 403 / 429, `Refresh token reuse detected`, `Account locked`

**Supply chain & runtime**
- [ ] CI green: lint, build, unit, e2e, `pnpm audit --audit-level=high`, migration drift check
- [ ] Dependabot enabled on the repository; `effect` override removed once Prisma ships a fix
- [ ] Base image pinned by digest; image scanned (e.g. Trivy / Docker Scout)
- [ ] Container runs as non-root (`node`) with a read-only root filesystem where the platform allows

**Observability**
- [ ] JSON logs shipped to central storage with retention; spot-check that no secrets appear
- [ ] `/health` wired to the orchestrator liveness probe
