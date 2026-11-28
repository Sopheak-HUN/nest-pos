import { Prisma } from '../../generated/prisma/client.js';

/**
 * Models that carry a `deletedAt` column. Every new model that follows the
 * base-column convention in schema.prisma must be added here.
 */
export const SOFT_DELETE_MODELS: ReadonlySet<Prisma.ModelName> =
  new Set<Prisma.ModelName>([
    Prisma.ModelName.User,
    Prisma.ModelName.RefreshToken,
  ]);

/** Read operations that hide soft-deleted rows by default. */
const FILTERED_OPERATIONS: ReadonlySet<string> = new Set([
  'findMany',
  'findFirst',
  'findFirstOrThrow',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
]);

type WhereInput = Record<string, unknown>;

/**
 * The slice of a model delegate the extension needs to turn deletes into
 * updates. Prisma's delegates are a union per model, so they are narrowed to
 * this structural shape once, here, instead of leaking casts elsewhere.
 */
interface SoftDeletableDelegate {
  update(args: {
    where: WhereInput;
    data: { deletedAt: Date };
  }): Promise<unknown>;
  updateMany(args: {
    where?: WhereInput;
    data: { deletedAt: Date };
  }): Promise<unknown>;
}

const delegateKey = (model: Prisma.ModelName): string =>
  model.charAt(0).toLowerCase() + model.slice(1);

/**
 * Adds `deletedAt: null` to a where clause, unless the caller explicitly set
 * `deletedAt` themselves. That explicit key is the opt-in for deleted rows:
 *
 *   { where: { deletedAt: { not: null } } }  -> only deleted rows
 *   { where: { deletedAt: undefined } }      -> deleted and live rows
 */
export const withSoftDeleteFilter = (
  where: WhereInput | undefined,
): WhereInput =>
  where !== undefined && 'deletedAt' in where
    ? where
    : { ...where, deletedAt: null };

const hasWhere = (args: unknown): args is { where?: WhereInput } =>
  typeof args === 'object' && args !== null;

/**
 * Soft delete as a Prisma Client extension.
 *
 * - `delete` / `deleteMany` become `update` / `updateMany` that set `deletedAt`.
 * - Reads (`findMany`, `findFirst`, `findUnique`, `count`, their *OrThrow
 *   variants, `aggregate`, `groupBy`) and updates skip rows whose `deletedAt`
 *   is set, so a deleted row can neither be read nor modified by accident.
 * - Opt in to deleted rows by putting `deletedAt` in the where clause, or
 *   bypass the extension entirely with `PrismaService.withDeleted`
 *   (also the only way to hard-delete).
 */
export const softDeleteExtension = Prisma.defineExtension((client) => {
  const delegateOf = (model: Prisma.ModelName): SoftDeletableDelegate =>
    (client as unknown as Record<string, SoftDeletableDelegate>)[
      delegateKey(model)
    ];

  return client.$extends({
    name: 'soft-delete',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          if (!SOFT_DELETE_MODELS.has(model)) return query(args);

          const where = hasWhere(args) ? args.where : undefined;

          if (operation === 'delete') {
            return delegateOf(model).update({
              where: withSoftDeleteFilter(where),
              data: { deletedAt: new Date() },
            });
          }

          if (operation === 'deleteMany') {
            return delegateOf(model).updateMany({
              where: withSoftDeleteFilter(where),
              data: { deletedAt: new Date() },
            });
          }

          if (FILTERED_OPERATIONS.has(operation) && hasWhere(args)) {
            return query({ ...args, where: withSoftDeleteFilter(where) });
          }

          if (FILTERED_OPERATIONS.has(operation)) {
            return query({
              where: withSoftDeleteFilter(undefined),
            } as typeof args);
          }

          return query(args);
        },
      },
    },
  });
});
