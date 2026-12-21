#!/usr/bin/env bash
# 자동 시험 `check`가 무엇을 돌릴지 정해요(2026-12-15 · Actions 시간 줄이기 — 프로젝트 문서 28-W0-3 기록 7장).
#
# 내보내는 것(GITHUB_OUTPUT · 없으면 화면에 찍기만):
#   skip_check = true  → 형 검사 · 규칙 · 단위 시험 · 빌드 파일 검사를 건너뜀(같은 커밋이 다른 가지에서 이미 통과)
#   screens    = none | pc | full
#     full = PC 1440 + 모바일 390 전부 / pc = PC만 / none = 화면 시험 안 함
#
# 규칙
#   main · test-home : 같은 커밋이 다른 가지에서 이미 통과했으면 그 몫은 다시 안 돌려요.
#                      화면 시험은 "전부(full)"를 통과한 기록이 있을 때만 건너뛰고, 없으면 전부 돌려요.
#                      → 시험용 홈 · 진짜 홈에 올라가는 화면 고침은 늘 PC + 모바일 화면 시험을 한 번은 지나요.
#   main만 하나 더   : main에서 마지막으로 "전부"를 통과한 커밋 뒤로 화면에 닿는 파일이 하나도 안 바뀌었으면
#                      화면 시험을 안 해요(화면이 그때와 같아서 · 2026-12-15 진짜 홈에도 이 파일을 넣으며 더함).
#   그 밖의 가지     : 같은 커밋이 다른 가지에서 이미 통과했으면 전부 건너뜀(v2에 앞으로 감기 같은 것).
#                      아니면 가지 전체(바탕 가지와 갈라진 곳부터)에서 바뀐 파일을 보고
#                      화면에 닿는 파일이 하나라도 있으면 PC만, 하나도 없으면 화면 시험 안 함.
#                      바탕 가지: w/… → v2 · 그 밖 → main
#   무엇이든 알아내지 못하면(조회 실패 등) 더 많이 돌리는 쪽으로 정해요.
#
# 환경 값: REF_NAME · EVENT · SHA · REPO · GH_TOKEN(자동 시험이 넣음)
set -u

out() {
  echo "$1=$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$1=$2" >> "$GITHUB_OUTPUT"; fi
}

# 화면에 닿지 않는 파일(여기에 안 걸리는 파일이 하나라도 바뀌면 화면 시험을 돌려요 — 모르는 파일은 "닿음"으로 봐요)
SCREEN_FREE='^(db/|lib/server/|lib/world/server/|lib/data/server/|scripts/|tests/(db|access|unit|seed|budget|supabase|screens-real|bot|world)/|\.github/workflows/(backend|experiments|bot[^/]*)\.yml$|playwright\.(real|bot)\.config\.ts$|vitest[^/]*\.mts$|vercel\.json$)|\.md$'

if [ "${EVENT:-push}" != "push" ]; then
  out skip_check false; out screens full; exit 0
fi

# 같은 커밋이 다른 가지에서 지난 기록: 1 = 그런 기록 있음 · check_ok / full_ok
look() {
  gh api "repos/${REPO}/actions/workflows/check.yml/runs?head_sha=${SHA}&per_page=50" \
    --jq "[.workflow_runs[] | select(.head_branch != \"${REF_NAME}\") | .id] | .[]" 2>/dev/null
}
check_ok=0; full_ok=0
for id in $(look); do
  jobs=$(gh api "repos/${REPO}/actions/runs/${id}/jobs?per_page=50" --jq '[.jobs[] | {n: .name, c: .conclusion}]' 2>/dev/null) || continue
  # 새 모양: "check" + "screens (full)" / 옛 모양(2026-12-15 전): "check" 한 일에 화면 시험 전부가 들어 있음
  c=$(echo "$jobs" | jq '[.[] | select(.n == "check" and .c == "success")] | length')
  s=$(echo "$jobs" | jq '[.[] | select(.n | startswith("screens"))] | length')
  f=$(echo "$jobs" | jq '[.[] | select(.n == "screens (full)" and .c == "success")] | length')
  if [ "${c:-0}" -gt 0 ]; then check_ok=1; fi
  if [ "${f:-0}" -gt 0 ] || { [ "${c:-0}" -gt 0 ] && [ "${s:-0}" -eq 0 ]; }; then full_ok=1; fi
done

# 그 커밋이 화면 시험 "전부"를 통과한 적이 있나(어느 가지에서든) — 0 있음 · 1 없음 · 2 조회가 안 됨
passed_full() {
  local ids id jobs
  ids=$(timeout 20 gh api "repos/${REPO}/actions/workflows/check.yml/runs?head_sha=$1&per_page=50" --jq '.workflow_runs[].id' 2>/dev/null) || return 2
  for id in $ids; do
    jobs=$(gh api "repos/${REPO}/actions/runs/${id}/jobs?per_page=50" --jq '[.jobs[] | {n: .name, c: .conclusion}]' 2>/dev/null) || continue
    echo "$jobs" | jq -e '(any(.[]; .n == "screens (full)" and .c == "success")) or (any(.[]; .n == "check" and .c == "success") and (any(.[]; .n | startswith("screens")) | not))' >/dev/null && return 0
  done
  return 1
}

# main: 마지막으로 전부 통과한 커밋(20개 앞까지) 뒤로 화면에 닿는 파일이 안 바뀌었나 — 못 찾거나 견주지 못하면 "바뀜"으로 봐요
screens_same_since_full() {
  local sha changed rc
  for sha in $(git rev-list --first-parent --skip=1 -n 20 HEAD 2>/dev/null); do
    passed_full "$sha"; rc=$?
    if [ $rc -eq 2 ]; then echo "지난 기록을 못 물어봤어요 — 화면 시험을 전부 돌려요"; return 1; fi
    [ $rc -eq 0 ] || continue
    changed=$(git diff --name-only "$sha" HEAD) || return 1
    echo "마지막으로 화면 시험 전부를 통과한 커밋 ${sha:0:7} 뒤로 바뀐 화면 쪽 파일:"
    if echo "$changed" | grep -v '^$' | grep -Ev "$SCREEN_FREE" | sed 's/^/  /' | grep .; then return 1; fi
    echo "  없음"; return 0
  done
  return 1
}

case "$REF_NAME" in
  main|test-home)
    out skip_check "$([ $check_ok -eq 1 ] && echo true || echo false)"
    if [ $full_ok -eq 1 ]; then out screens none
    elif [ "$REF_NAME" = main ] && screens_same_since_full; then out screens none
    else out screens full; fi
    exit 0 ;;
esac

if [ $check_ok -eq 1 ]; then
  echo "다른 가지에서 이미 통과한 커밋이에요 — 다시 돌리지 않아요"
  out skip_check true; out screens none; exit 0
fi
out skip_check false

case "$REF_NAME" in w/*) base=v2 ;; *) base=main ;; esac
if ! git fetch -q origin "+refs/heads/$base:refs/remotes/origin/$base" 2>/dev/null || ! mb=$(git merge-base "origin/$base" HEAD 2>/dev/null); then
  echo "바탕 가지($base)와 견주지 못했어요 — PC 화면 시험을 돌려요"
  out screens pc; exit 0
fi
changed=$(git diff --name-only "$mb" HEAD)
touch=$(echo "$changed" | grep -v '^$' | grep -Ev "$SCREEN_FREE" || true)
echo "바탕 가지 $base 와 갈라진 곳부터 바뀐 파일 $(echo "$changed" | grep -c . ) 개"
if [ -n "$touch" ]; then
  echo "화면에 닿는 파일:"; echo "$touch" | head -20 | sed 's/^/  /'
  out screens pc
else
  echo "화면에 닿는 파일 없음 — 화면 시험을 건너뛰어요"
  out screens none
fi
