#!/bin/bash
cd "$(dirname "$0")/.." || exit 1

[ -d node_modules ] || bun install --frozen-lockfile || exit 1

failed=()
bun test || failed+=("bun test")
bun run typecheck || failed+=("typecheck")
bun run lint || failed+=("lint")

if [ ${#failed[@]} -gt 0 ]; then
  echo "Failed: ${failed[*]}"
  exit 1
fi
echo "All checks passed"
