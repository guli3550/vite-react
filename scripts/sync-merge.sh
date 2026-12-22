#!/usr/bin/env bash
# Temporary: merge main into the APK 1.3.8 branch, verify, push to a result branch.
set -uo pipefail

APK=apk/v1.3.8-update-prompt-2026-12-22
RESULT=sync/apk-1.3.8-result
APK_SHA=862ee8c5cd1c868c0514dcda5d0043a141a8a6be
MAIN_SHA=f7380a85f4bb18257577019221df4ef9f2d2b91a
SYNC_SHA=$(git rev-parse HEAD)
OUT=/tmp/result
mkdir -p "$OUT"
FAILED=0

note() { echo "$*" | tee -a "$OUT/status.txt"; }

finish() {
  git merge --abort 2>/dev/null || true
  git checkout -f "$SYNC_SHA" >/dev/null 2>&1
  mkdir -p .sync-result
  cp "$OUT"/* .sync-result/
  git add -f .sync-result
  git commit -m "ci: add sync result [skip ci]"
  git push origin HEAD:sync/main-into-apk-1.3.8
}
trap finish EXIT

die() { note "BLOCKER: $*"; exit 1; }

run() {
  local name=$1; shift
  if "$@" > /tmp/step.log 2>&1; then
    note "PASS $name"
  else
    note "FAIL $name"; FAILED=1
  fi
  tail -n 150 /tmp/step.log > "$OUT/$name.log"
}

git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git config merge.conflictstyle diff3
git fetch origin main "$APK" || die "fetch failed"
[ "$(git rev-parse origin/main)" = "$MAIN_SHA" ] || die "main moved"
[ "$(git rev-parse "origin/$APK")" = "$APK_SHA" ] || die "APK branch moved"

git checkout -B result "$APK_SHA" || die "checkout failed"
git merge --no-commit --no-ff "$MAIN_SHA" || true

cat > /tmp/resolve.py <<'PY'
import re, pathlib

PATTERN = re.compile(r'^<{7} [^\n]*\n(.*?)^\|{7} [^\n]*\n.*?^={7}\n(.*?)^>{7} [^\n]*\n', re.M | re.S)

def resolve(path, pick):
    p = pathlib.Path(path)
    text, n = PATTERN.subn(pick, p.read_text(encoding='utf-8'))
    assert n == 1, f'{path}: expected 1 conflict, found {n}'
    p.write_text(text, encoding='utf-8')

# APK side is stricter (payload shape + future timestamp checks).
resolve('src/utils/productQueryCache.ts', lambda m: m.group(1))

# main's instant-open logic, but keep the native API origin.
def profile(m):
    theirs = m.group(2)
    old = 'fetch(`/api/products/${encodeURIComponent(String(product.id))}`, {'
    new = 'fetch(buildApiUrl(`/api/products/${encodeURIComponent(String(product.id))}`), {'
    assert theirs.count(old) == 1, 'profile fetch not found'
    return theirs.replace(old, new)

resolve('src/components/profile/GuliMarketProfile.tsx', profile)
PY
python3 /tmp/resolve.py || die "conflict resolution failed"

git checkout --ours bun.lock || die "bun.lock checkout failed"
bun install > "$OUT/bun-install.log" 2>&1 || die "bun install failed"
bun install --frozen-lockfile >> "$OUT/bun-install.log" 2>&1 || die "lockfile mismatch"

git add src bun.lock tests
[ -z "$(git diff --name-only --diff-filter=U)" ] || die "unresolved files remain"
git diff --cached --check || die "diff --check failed"
git diff --cached --stat > "$OUT/diffstat.txt"
git commit -m "chore(android): merge latest production main into APK 1.3.8" || die "commit failed"
note "merge_commit=$(git rev-parse HEAD)"

export REQUIRE_CATEGORY_RIBBON_MANIFEST=1
run build npm run build
run test npm test
run keepalive node --experimental-strip-types --test tests/keepalive-followup.test.mjs
run lint npm run lint
run android bash -c 'npx cap add android && npx cap sync android && cd android && ./gradlew assembleDebug --no-daemon'

[ "$FAILED" = 0 ] || die "checks failed, nothing pushed to result branch"
git push origin "HEAD:refs/heads/$RESULT" || die "result push failed"
note "PUSHED $RESULT"
