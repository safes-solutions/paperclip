#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/../.."
expected="$(sed -n 's/^ARG PAPERCLIP_RUNNER_LOCK_SHA256=//p' docker/daytona-runner/Dockerfile)"
if [[ ! "$expected" =~ ^[0-9a-f]{64}$ ]]; then
  echo "Missing or invalid standalone lock digest in the Daytona Dockerfile" >&2
  exit 1
fi

verify_lock() {
  printf '%s  pnpm-lock.yaml\n' "$expected" | shasum -a 256 -c -
}

if verify_lock >/dev/null 2>&1; then
  exit 0
fi
if ! git diff --quiet HEAD -- pnpm-lock.yaml; then
  echo "Refusing to overwrite local pnpm-lock.yaml changes. Use a clean build checkout." >&2
  exit 1
fi

pnpm install --resolution-only --ignore-scripts --no-frozen-lockfile
verify_lock
