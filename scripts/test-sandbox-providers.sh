#!/usr/bin/env bash
# Provider packages are deliberately excluded from the workspace. Test them
# against this checkout's plugin SDK without modifying the workspace lock.
set -euo pipefail
cd "$(dirname "$0")/.."
ulimit -c 0
node scripts/ensure-plugin-build-deps.mjs
test -f packages/plugins/sandbox-providers/daytona/pnpm-lock.yaml

for provider in packages/plugins/sandbox-providers/*/package.json; do
  (
    cd "${provider%/package.json}"
    echo "Testing ${provider%/package.json}"
    if [[ -f pnpm-lock.yaml ]]; then
      pnpm install --frozen-lockfile --ignore-scripts
    else
      # The other standalone providers do not yet ship their own locks.
      pnpm install --ignore-workspace --ignore-scripts --no-frozen-lockfile
    fi
    mkdir -p node_modules/@paperclipai
    ln -sfn ../../../../sdk node_modules/@paperclipai/plugin-sdk
    node node_modules/vitest/vitest.mjs run --config vitest.config.ts
  )
done
