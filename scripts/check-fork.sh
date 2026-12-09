#!/usr/bin/env bash
set -eo pipefail

echo "=== Gate 1: Check forbidden matrix-js-sdk imports ==="
# Exclude upstream legacy migration stores and attribution comments (see spec §7)
FORBIDDEN_SDK=$(git grep -rn "matrix-js-sdk" src/app/ src/client/ 2>/dev/null | grep -vE "FALLBACK_CRYPTO_STORE_NAME|FALLBACK_SYNC_STORE_NAME_FULL|migration code from matrix-js-sdk|randomstring\.ts" || true)
if [ -n "$FORBIDDEN_SDK" ]; then
  echo "FAIL: matrix-js-sdk imports found in app/client code!"
  echo "$FORBIDDEN_SDK"
  exit 1
fi
echo "OK: No matrix-js-sdk imports."

echo "=== Gate 2: Check merge conflict markers ==="
if git grep -rnE "^<{7}|^={7}|^>{7}" src/ 2>/dev/null; then
  echo "FAIL: Conflict markers found!"
  exit 1
fi
echo "OK: No conflict markers."

echo "=== Gate 3: TypeScript typecheck ==="
npx tsc --noEmit
echo "OK: Typecheck passed (0 errors)."

echo "=== Gate 4: Production build ==="
npm run build
echo "OK: Build succeeded."

echo "=== ALL GATES PASSED ==="
