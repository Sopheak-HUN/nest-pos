# Free POS API

NestJS 12 (ESM, strict TypeScript) · PostgreSQL 17 · Prisma 7 · pnpm 12 · Node 24.

- **Phase 1:** config with fail-fast validation, web/mobile access control (CORS allowlist + API key), Swagger.
- **Phase 2:** Prisma with snake_case conventions, soft delete, migrations, Users CRUD, Docker.
- **Phase 3:** OWASP hardening: JWT + rotating refresh tokens, IDOR checks, rate limits, logging, error hygiene.

Details: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) (setup, daily workflow, adding features, testing, PRs) ·
[docs/SECURITY.md](docs/SECURITY.md) (OWASP mapping, review findings, pre-prod checklist) ·
[docs/DATABASE.md](docs/DATABASE.md) (conventions, soft delete, migration workflow).

## Structure

```
src/
├── main.ts                      bootstrap, socket timeouts
├── app.setup.ts                 shared HTTP setup (https, helmet, CORS, body limit, pipes, Swagger)
├── app.module.ts                config, logger, throttler, global guards/filters/interceptor
├── app.controller.ts            GET / (API-key gate smoke test)
├── config/                      app, auth, database, security (helmet/CORS), swagger,
│                                throttler, logger (redaction), env.validation, env.parsers
├── common/
│   ├── auth/                    AuthenticatedUser type, @Public/@Anonymous resolution
│   ├── decorators/              public, anonymous, roles, current-user, auth-throttle
│   ├── dto/                     pagination.dto.ts
│   ├── filters/                 all-exceptions, prisma-exception, error-response
│   ├── guards/                  api-key.guard.ts, roles.guard.ts
│   ├── interceptors/            timeout.interceptor.ts
│   ├── middleware/              require-https.middleware.ts
│   └── security/                api-key-matcher.ts, password-hasher.service.ts (argon2id)
├── prisma/                      prisma.module.ts (@Global), prisma.service.ts, extensions/soft-delete
├── health/                      health.controller.ts (@Public)
├── generated/prisma/            Prisma client (generated, git-ignored)
└── modules/
    ├── users/                   module, controller, service, repository, access-policy, dto/
    └── auth/                    module, controller, service, repositories, token service,
                                 lockout policy, guards/jwt-auth.guard.ts, dto/
prisma/                          schema.prisma, migrations/, seed.ts
test/                            e2e: access-control, users, auth, security (+ helpers)
docker/                          entrypoint.sh, postgres/init (creates free_pos_test)
.github/                         ci.yml, dependabot.yml
```

## Getting started

```bash
corepack enable                      # provides pnpm 12.23.0 (packageManager field)
pnpm install                         # also runs `prisma generate`
cp .env.example .env                 # then replace every placeholder
pnpm db:up                           # Postgres 17 on localhost:5433 (+ free_pos_test DB)
pnpm prisma:migrate:deploy           # or prisma:migrate:dev while changing the schema
pnpm prisma:seed                     # optional dev user (prints a generated password once)
pnpm start:dev                       # http://localhost:3000, docs at /docs
```

Quality gate: `pnpm lint && pnpm build && pnpm test && pnpm test:e2e` (e2e needs `pnpm db:up`).

Production image: `docker build -t free-pos-api .`, then `docker run <image> migrate` as a
release step and `docker run <image>` to serve (see `.env.production.example`).

## Access model

| Client | Must send | Gate |
| --- | --- | --- |
| Web app (browser) | `Origin` from `CORS_ALLOWED_ORIGINS` + `Authorization: Bearer <jwt>` | CORS, then JWT |
| Mobile app / scripts | `x-api-key` + `Authorization: Bearer <jwt>` | ApiKeyGuard, then JWT |
| Sign-in / sign-up / refresh | the API key or allowed Origin only (`@Anonymous`) | rate limited (`auth` budget) |
| `/health` | nothing (`@Public`) | — |
| `/docs` | basic auth (`SWAGGER_USER` / `SWAGGER_PASSWORD`) | off when `SWAGGER_ENABLED=false` |

CORS only protects browsers, so non-browser clients need the API key. A key shipped
inside a mobile app can be extracted: it is a basic gate, not user authentication.
That job belongs to the JWT.

## Verification

Shell setup for the examples:

```bash
set -a; . ./.env; set +a
KEY=${MOBILE_API_KEYS%%,*}; API=http://localhost:3000
```

### Phase 1: access control and Swagger

```bash
curl -i $API/                                                   # no key           → 401
curl -i -H "x-api-key: wrong" $API/                             # bad key          → 401
curl -i -H "x-api-key: $KEY" $API/                              # valid key        → 200
curl -i -H "Origin: http://localhost:5173" $API/                # allowed origin   → 200 + Access-Control-Allow-Origin
curl -i -X OPTIONS -H "Origin: http://localhost:5173" \
     -H "Access-Control-Request-Method: POST" \
     -H "Access-Control-Request-Headers: x-api-key,content-type" $API/   # preflight → 204, allows x-api-key
curl -i -H "Origin: https://evil.example" $API/                 # disallowed       → 401, no CORS headers
curl -i $API/health                                             # public           → 200 {"status":"ok"}
curl -i $API/docs/                                              # no basic auth    → 401
curl -i -u "$SWAGGER_USER:$SWAGGER_PASSWORD" $API/docs/         # basic auth       → 200 (Swagger UI)
```

### Phase 2: database and CRUD

```bash
pnpm prisma:migrate:deploy && pnpm prisma:generate && pnpm start:dev

# create an account (also returns tokens)
curl -s -H "x-api-key: $KEY" -H 'content-type: application/json' \
  -d '{"email":"alice@example.com","password":"Sup3rSecretPass","firstName":"Alice","lastName":"Doe"}' \
  $API/auth/register
TOKEN=$(curl -s -H "x-api-key: $KEY" -H 'content-type: application/json' \
  -d '{"email":"alice@example.com","password":"Sup3rSecretPass"}' $API/auth/login | jq -r .accessToken)
AUTH=(-H "x-api-key: $KEY" -H "Authorization: Bearer $TOKEN")

curl -s "${AUTH[@]}" $API/users/me                                        # read   → 200, no passwordHash
curl -s "${AUTH[@]}" -X PATCH -H 'content-type: application/json' \
     -d '{"lastName":"Smith"}' $API/users/me                              # update → 200
curl -s "${AUTH[@]}" -X DELETE -o /dev/null -w '%{http_code}\n' $API/users/me   # soft delete → 204
curl -s "${AUTH[@]}" -o /dev/null -w '%{http_code}\n' $API/users/me       # afterwards → 401 (user gone)

# admin: register admin@example.com as above, promote it, sign in again, then list
# (pagination: ?page=1&limit=20, max 100)
docker exec free-pos-postgres psql -U postgres -d free_pos -c \
  "update users set role='ADMIN' where email='admin@example.com';"
ADMIN_TOKEN=$(curl -s -H "x-api-key: $KEY" -H 'content-type: application/json' \
  -d '{"email":"admin@example.com","password":"Sup3rSecretPass"}' $API/auth/login | jq -r .accessToken)
curl -s -H "x-api-key: $KEY" -H "Authorization: Bearer $ADMIN_TOKEN" "$API/users?page=1&limit=20"   # → { data, meta }

# snake_case check
docker exec free-pos-postgres psql -U postgres -d free_pos -c '\d users'
docker exec free-pos-postgres psql -U postgres -d free_pos -c '\d refresh_tokens'
```

### Phase 3: security checks

```bash
# IDOR: another user's id → 403;  non-admin listing → 403
curl -s "${AUTH[@]}" -o /dev/null -w '%{http_code}\n' $API/users/<other-user-uuid>
curl -s "${AUTH[@]}" -o /dev/null -w '%{http_code}\n' $API/users
# Mass assignment → 400
curl -s "${AUTH[@]}" -X PATCH -H 'content-type: application/json' -d '{"role":"ADMIN"}' $API/users/me
# No user enumeration: both → 401 "Invalid credentials"
curl -s -H "x-api-key: $KEY" -H 'content-type: application/json' -d '{"email":"nobody@example.com","password":"x"}' $API/auth/login
# Rate limit: the 6th login within a minute → 429 with Retry-After-auth
for i in 1 2 3 4 5 6; do curl -s -o /dev/null -w '%{http_code} ' -H "x-api-key: $KEY" \
  -H 'content-type: application/json' -d '{"email":"a@example.com","password":"x"}' $API/auth/login; done; echo
# Refresh rotation + reuse detection: the second use of the same token → 401 and its family is revoked
# Body limit → 413;  malformed JSON → generic 400;  errors carry requestId, no stack
# Headers: CSP, no x-powered-by;  HSTS + HTTPS-only when NODE_ENV=staging|production
curl -sI $API/health | grep -iE 'content-security|x-powered|strict-transport'
# Logs: no secrets
pnpm start:dev 2>&1 | grep -E "$KEY|Sup3rSecretPass" || echo "no secrets in logs"
pnpm audit --audit-level=high --prod
```

Automated: `test/access-control.e2e-spec.ts`, `test/users.e2e-spec.ts`,
`test/auth.e2e-spec.ts`, `test/security.e2e-spec.ts`, and the `*.spec.ts` unit tests.

## Pitfalls

- **API key rotation:** `MOBILE_API_KEYS` accepts several keys. Add the new key next to the old
  one, ship the app release, wait for old versions to age out, then remove the old key.
  Keys inside apps leak; treat them as public-ish and rely on JWTs for real access control.
- **JWT secret rotation:** there is a single `JWT_ACCESS_SECRET`. Changing it invalidates
  every access token (users refresh transparently; refresh tokens are unaffected).
- **`.env` is never committed:** it is git-ignored and docker-ignored. Templates are
  `.env*.example`. Deployed environments read secrets from the platform.
- **Regenerate the Prisma client** after every schema change (`pnpm prisma:generate`; `build`
  and `postinstall` do it too). A stale client compiles against old types.
- **`migrate dev` is local only:** it can reset the database. CI and production use
  `migrate deploy`. Review generated SQL before applying.
- **Connection pooling:** each instance opens up to `DATABASE_POOL_MAX` connections. Keep
  `instances × pool` under Postgres `max_connections`, or put PgBouncer in front (then use
  transaction pooling and keep interactive transactions short).
- **Transactions:** use `prisma.client.$transaction([...])` for independent writes or the
  interactive form for read-then-write. Keep them short: they hold a pooled connection and row
  locks. The soft-delete extension also applies inside them.
- **Soft delete + unique email:** a soft-deleted user still owns their email.
- **Rate limits are per instance** (in-memory). Use shared storage before scaling out, and set
  `TRUST_PROXY` correctly or all clients share one IP bucket.
- **Prisma 8** is in release candidate. Stay on 7.x until it is stable; upgrade CLI, client and
  adapter together.
