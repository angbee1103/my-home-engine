#!/usr/bin/env bash
# 자동 시험 `backend`를 돌릴지 정해요(세계형 W1-① · 프로젝트 문서 26 8장 끝 줄 — check-plan.sh와 같은 생각).
#
# 내보내는 것(GITHUB_OUTPUT · 없으면 화면에 찍기만):
#   skip = true → 같은 커밋이 **다른 가지에서** 세 일(db · supabase · real-screens)을 한 번에 다 통과했어요. 다시 안 돌려요
#                 (작업 가지 → test-home → v2처럼 같은 커밋을 앞으로 감는 올리기).
#   skip = false → 그 밖에는 늘 전부 돌려요: 처음 보는 커밋 · 하나라도 떨어졌거나 건너뛴 기록 · 손으로 누른 실행 · 물어보지 못했을 때.
#
# 환경 값: REF_NAME · EVENT · SHA · REPO · GH_TOKEN(자동 시험이 넣음 — 읽기 권한만)
set -u

out() {
  echo "$1=$2"
  if [ -n "${GITHUB_OUTPUT:-}" ]; then echo "$1=$2" >> "$GITHUB_OUTPUT"; fi
}

if [ "${EVENT:-push}" != "push" ]; then
  echo "손으로 누른 실행이에요 — 전부 돌려요"
  out skip false; exit 0
fi

ids=$(gh api "repos/${REPO}/actions/workflows/backend.yml/runs?head_sha=${SHA}&per_page=50" \
  --jq "[.workflow_runs[] | select(.head_branch != \"${REF_NAME}\") | .id] | .[]" 2>/dev/null) || {
  echo "지난 기록을 못 물어봤어요 — 전부 돌려요"
  out skip false; exit 0
}
for id in $ids; do
  jobs=$(gh api "repos/${REPO}/actions/runs/${id}/jobs?per_page=50" --jq '[.jobs[] | {n: .name, c: .conclusion}]' 2>/dev/null) || continue
  # 건너뛴 일(skipped)은 통과로 치지 않아요 — 정말 돌아서 통과한 기록만
  if echo "$jobs" | jq -e '[.[] | select(.c == "success") | .n] as $ok | all("db", "supabase", "real-screens"; . as $n | $ok | index($n) != null)' >/dev/null 2>&1; then
    echo "같은 커밋이 다른 가지에서 이미 전부 통과했어요(실행 ${id}) — 다시 돌리지 않아요"
    out skip true; exit 0
  fi
done
echo "이 커밋이 전부 통과한 기록이 없어요 — 전부 돌려요"
out skip false
