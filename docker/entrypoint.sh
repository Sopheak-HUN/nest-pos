#!/bin/sh
# Container entrypoint.
#
#   serve    (default) start the API. If RUN_MIGRATIONS=true, apply pending
#            migrations first. Fine for a single instance.
#   migrate  apply pending migrations and exit. Preferred with several
#            replicas: run it once as a release step / Kubernetes Job before
#            rolling out, so instances never race each other on migrations.
#
# Always `prisma migrate deploy` (applies committed migrations only).
# NEVER `prisma migrate dev` outside a developer machine: it can reset data.
set -eu

migrate() {
  echo "Applying pending database migrations..."
  ./node_modules/.bin/prisma migrate deploy
}

case "${1:-serve}" in
  migrate)
    migrate
    ;;
  serve)
    if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
      migrate
    fi
    exec node dist/main.js
    ;;
  *)
    exec "$@"
    ;;
esac
