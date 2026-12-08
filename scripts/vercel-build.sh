#!/usr/bin/env bash
# Vercel runs `vercel-build` instead of `build` when it exists.
# Production: apply release migrations first. If they fail, the build fails and the old deploy stays live.
set -euo pipefail
if [ "${VERCEL_ENV:-}" = "production" ]; then
  echo "[build] VERCEL_ENV=production: applying release migrations before next build."
  node scripts/apply-release-migrations.mjs
else
  echo "[build] VERCEL_ENV=${VERCEL_ENV:-unset}: skipping migrations."
fi
exec npx next build
