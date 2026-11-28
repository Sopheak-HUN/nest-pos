# Database (PostgreSQL + Prisma 7)

Prisma **7.10.1** (latest stable; 8.x is still a release candidate) with the
`prisma-client` generator (ESM output in `src/generated/prisma`, git-ignored),
`prisma.config.ts` for the CLI, and the `@prisma/adapter-pg` driver adapter at
runtime (`src/prisma/prisma.service.ts`).

## Conventions (every model)

Documented at the top of `prisma/schema.prisma`; copy them for every new model.

1. **snake_case in the database, camelCase in the client.** `@@map("plural_snake")` on
   the model, `@map("snake_case")` on every multi-word field, explicit `map:` on
   indexes and constraints.
2. **UUID v4 primary key:** `id String @id @default(uuid()) @db.Uuid`.
3. **Three base columns**, verbatim:

   ```prisma
   createdAt DateTime  @default(now()) @map("created_at") @db.Timestamp(3)
   updatedAt DateTime  @updatedAt      @map("updated_at") @db.Timestamp(3)
   deletedAt DateTime?                 @map("deleted_at") @db.Timestamp(3)

   @@index([deletedAt], map: "<table>_deleted_at_idx")
   ```

4. **Register the model for soft delete** in `SOFT_DELETE_MODELS`
   (`src/prisma/extensions/soft-delete.extension.ts`).

## Soft delete

`PrismaService.client` is extended with `softDeleteExtension`:

| Call | Becomes |
| --- | --- |
| `delete` / `deleteMany` | `update` / `updateMany` setting `deleted_at = now()` |
| `findMany`, `findFirst(OrThrow)`, `findUnique(OrThrow)`, `count`, `aggregate`, `groupBy`, `update(Many)` | `where` gets `deletedAt: null` |

Opting in to deleted rows:

```ts
prisma.client.user.findMany({ where: { deletedAt: { not: null } } }); // only deleted
prisma.client.user.count({ where: { deletedAt: undefined } });        // live + deleted
prisma.withDeleted.user.findUnique({ where: { id } });                // raw client, no filter
prisma.withDeleted.user.delete({ where: { id } });                    // the only hard delete
```

Note: the unique index on `email` also covers soft-deleted rows, so a deleted
user's email cannot be re-registered until the row is purged or anonymized.

## Migrations workflow

Initial migration: `create_users_table`. Later ones in this repo show the ALTER
flow: `add_auth_fields_to_users` (ALTER TABLE) and `create_refresh_tokens_table`.

### Altering a table

```bash
# 1. Edit prisma/schema.prisma, e.g. add to model User:
#      loyaltyPoints Int @default(0) @map("loyalty_points")

# 2. Generate the migration WITHOUT applying it, and review the SQL
pnpm prisma:migrate:dev --name add_loyalty_points_to_users --create-only
cat prisma/migrations/*_add_loyalty_points_to_users/migration.sql

# 3. Flag anything destructive before applying:
#    - DROP COLUMN / DROP TABLE (data loss)
#    - type changes (may fail or truncate)
#    - NOT NULL without DEFAULT on a table that has rows (fails)
#    - renames (Prisma emits DROP + ADD: edit the SQL to RENAME COLUMN instead)

# 4. Apply locally and regenerate the client
pnpm prisma:migrate:dev
pnpm prisma:generate

# 5. Update DTOs, response DTOs and Swagger docs; commit schema + migration together
```

Never edit a migration that has been applied anywhere; add a new one.

### `migrate dev` vs `migrate deploy`

| | `prisma migrate dev` | `prisma migrate deploy` |
| --- | --- | --- |
| Where | developer machine only | CI, staging, production |
| Creates migrations | yes, from schema changes | never |
| Applies | pending + new | pending committed migrations only |
| May reset the DB | **yes** (drift, edited migrations, shadow DB) | never |
| Runs generators / seed | yes | no |

In production the container runs `migrate deploy` via `docker/entrypoint.sh`:
`docker run <image> migrate` as a release step (preferred with several
replicas), or `RUN_MIGRATIONS=true` on a single instance.

## Scripts

| Script | Command |
| --- | --- |
| `pnpm db:up` / `pnpm db:down` | start / stop the dev Postgres (docker compose, host port 5433) |
| `pnpm prisma:generate` | `prisma generate` (also runs on `postinstall` and `build`) |
| `pnpm prisma:migrate:dev` | `prisma migrate dev` |
| `pnpm prisma:migrate:deploy` | `prisma migrate deploy` |
| `pnpm prisma:migrate:status` | `prisma migrate status` |
| `pnpm prisma:studio` | `prisma studio` |
| `pnpm prisma:seed` | `prisma db seed` (dev only, idempotent) |
