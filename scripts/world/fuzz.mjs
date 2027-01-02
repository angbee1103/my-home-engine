/**
 * 블록 무작위 조합 시험의 **긴 판** — `npm run test:fuzz`(28 문서 8-3 · D11-review-4 2장).
 *
 * 빠른 판(씨앗 500 · DB 견주기 12 · 시험 플레이 견주기 24 · GM 화면 조합 4)은 올릴 때마다 자동 시험이 돌려요. 이 긴 판은 묶음 끝 · 엔진(lib/world/engine)이나 판 싣기 · 적기(lib/world/server/board.ts)를 고친 뒤에 사람이(Claude가) 한 번 돌려요.
 * - 메모리: 씨앗 FUZZ_N개(처음 값 20,000 — 1분쯤)
 * - 진짜 DB와 견주기: 씨앗 FUZZ_DB_N개(처음 값 300 — 1분쯤 · 이 컴퓨터에 PostgreSQL이 있거나 TEST_DATABASE_URL이 있어야 해요. 없으면 메모리만)
 * - 시험 플레이와 견주기: 씨앗 FUZZ_TRY_N개(처음 값 300 — 1분쯤 · W9-⑤-나 — 대련을 켠 세계도 끝까지)
 * - GM 화면이 만들 수 있는 조합(9단계 뒤 검토 · D11-review-9 2장): 씨앗 FUZZ_GM_N개(처음 값 60 — 3 ~ 4분쯤 · 진짜 저장 문에 무작위 저장 → 화면 · 진입 · 지운 번호 · 동시에 저장 · 노는 중에 저장)
 * - 시작 씨앗을 바꾸려면 FUZZ_SEED=100001처럼. 떨어진 씨앗 하나만 다시: FUZZ_SEED=씨앗 FUZZ_N=1 npx vitest run tests/unit/world-fuzz.test.ts
 */
import { spawnSync } from "node:child_process";

const env = { ...process.env, FUZZ_N: process.env.FUZZ_N ?? "20000", FUZZ_DB_N: process.env.FUZZ_DB_N ?? "300", FUZZ_TRY_N: process.env.FUZZ_TRY_N ?? "300", FUZZ_GM_N: process.env.FUZZ_GM_N ?? "60" };
const run = (cmd, args) => spawnSync(cmd, args, { stdio: "inherit", env }).status ?? 1;

console.log(`\n■ 메모리 — 씨앗 ${env.FUZZ_N}개`);
const mem = run("npx", ["vitest", "run", "tests/unit/world-fuzz.test.ts"]);
console.log(`\n■ 진짜 DB와 견주기 — 씨앗 ${env.FUZZ_DB_N}개`);
const db = run("node", ["scripts/db/test-db.mjs", "tests/db/world-fuzz.test.ts"]);
console.log(`\n■ 시험 플레이와 견주기 — 씨앗 ${env.FUZZ_TRY_N}개`);
const tr = run("node", ["scripts/db/test-db.mjs", "tests/db/world-try.test.ts"]);
console.log(`\n■ GM 화면이 만들 수 있는 조합 — 씨앗 ${env.FUZZ_GM_N}개`);
const gm = run("node", ["scripts/db/test-db.mjs", "tests/db/world-gm-fuzz.test.ts", "--disable-console-intercept"]);
process.exit(mem || db || tr || gm);
