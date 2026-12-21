/**
 * 한 달 계산표(백엔드 B16 · 24 문서 5-2) — 잰 값 × 쓰는 모습 = 한 달 치를 무료 한도와 견줘요.
 *
 * 읽는 것(먼저 만들어 둬요):
 *   test-results-db/budget.json         ← npm run test:db -- tests/db/budget-all.test.ts (화면마다 DB에서 받는 양 · 문 호출 · 보낸 양 · 큰 홈)
 *   test-results-measure/*.json         ← npx playwright test -c playwright.real.config.ts measure (브라우저가 실제로 보낸 요청 · 받은 양)
 * 돌리기: node scripts/budget/month.mjs  → 표를 찍어요(마크다운). 숫자는 어림이에요 — 진짜 값은 시험용 홈의 Supabase · Vercel 사용량 화면과 견줘요.
 *
 * 목표(24 문서 5-2): "많이 쓰는 날이 매일"에서 Supabase 나가는 양(A)은 한도의 60% 이하 · Vercel 호출(B) · 요청(B3)은 40% 이하.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..", "..");
const need = (p) => {
  if (!existsSync(join(ROOT, p))) {
    console.error(`${p}이(가) 없어요 — 이 파일 맨 위의 차례대로 먼저 재 주세요.`);
    process.exit(1);
  }
  return join(ROOT, p);
};
const db = JSON.parse(readFileSync(need("test-results-db/budget.json"), "utf8"));
const dir = need("test-results-measure");
const shots = readdirSync(dir).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")));

/* ── 잰 값 ─────────────────────────────────────────── */
const KB = 1024;
const MB = KB * KB;
const GB = MB * KB;
const rowsOf = (home) => db.rows.filter((r) => r.home === home);
const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const net = (hs) => hs.filter((h) => h.net);
const bytes = (hs) => net(hs).reduce((a, h) => a + h.bytes, 0);
const prefetch = (hs) => net(hs).filter((h) => h.url.includes("_rsc=")).length;
/** 서버 문 요청 수(묶음은 하나) — Vercel이 세는 서버 호출 */
const doorReqs = (hs) => hs.filter((h) => h.door).length;

function measured(home) {
  const r = rowsOf(home);
  const pick = (who, name) => r.find((x) => x.who === who && x.name === name);
  const inScreens = r.filter((x) => x.who === "member1" && x.name !== "홈");
  return {
    memberEntry: pick("member1", "홈").entry, // 들어올 때(화면 틀 + 홈)
    guestEntry: pick("guest", "홈").entry,
    screen: {
      calls: avg(inScreens.map((x) => x.inApp.calls)),
      dbBytes: avg(inScreens.map((x) => x.inApp.dbBytes)),
      outBytes: avg(inScreens.map((x) => x.inApp.outBytes)),
      ms: avg(inScreens.map((x) => x.inApp.ms)),
    },
    list: pick("member1", "포스팅 목록").inApp,
  };
}
const small = measured("시험 자료 홈");
const big = measured("큰 홈");

const journey = Object.fromEntries(shots.filter((s) => s.steps).map((s) => [s.who, s.steps]));
const screenOf = (who, name) => shots.find((s) => !s.steps && s.who === who && s.name === name);
const mHome = screenOf("member1", "홈");
const gHome = screenOf("guest", "홈");
const mSteps = journey.member1.slice(1).filter((s) => s.name !== "홈으로");
const web = {
  memberEntryWarm: { req: net(mHome.warm).length, pre: prefetch(mHome.warm), bytes: bytes(mHome.warm), doors: doorReqs(mHome.warm) },
  guestEntryCold: { req: net(gHome.cold).length, pre: prefetch(gHome.cold), bytes: bytes(gHome.cold), doors: doorReqs(gHome.cold) },
  // 홈 안에서 옮길 때 한 화면: 링크를 눌러 받은 것(화면 파일 · RSC · 문 · 미리 받기)
  screen: { req: avg(mSteps.map((s) => net(s.hits).length)), pre: avg(mSteps.map((s) => Math.max(0, prefetch(s.hits) - 1))), bytes: avg(mSteps.map((s) => bytes(s.hits))), doors: avg(mSteps.map((s) => doorReqs(s.hits))) },
  // 다시 오는 멤버가 홈 안에서 옮긴 화면 하나: 그 화면의 화면 파일은 이미 기억하고 있어요 → 서버 문 + 누른 화면 받기(RSC) 하나 + 탭 아이콘 0
  screenWarm: { req: avg(mSteps.map((s) => doorReqs(s.hits))) + 1, bytes: avg(mSteps.map((s) => net(s.hits).filter((h) => h.door || h.url.includes("_rsc=")).reduce((a, h) => a + h.bytes, 0))) },
};

/* ── 쓰는 모습(24 문서 3-1 · 24-2 문서 1장) ─────────────── */
const SCENARIOS = [
  { key: "real", name: "지금 쓰는 모습(홈 멤버 2명 · 틈날 때마다 하루 60번 · 한 번에 1 ~ 2화면)", people: 2, entries: 60, screens: 1, guestScreens: 50, buttons: 100, idleHours: 3 },
  { key: "busy", name: "많이 쓰는 날이 매일(10명 · 하루 30번 · 한 번에 5화면)", people: 10, entries: 30, screens: 4, guestScreens: 200, buttons: 1000, idleHours: 3 },
  { key: "top", name: "위쪽 끝(10명 · 하루 100번 · 한 번에 2화면)", people: 10, entries: 100, screens: 1, guestScreens: 200, buttons: 1000, idleHours: 3 },
];

/** 그 밖의 어림(재지 못한 것 — 표 아래에 적어요) */
const GUESS = {
  button: { calls: 3, dbBytes: 5 * KB, outBytes: 3 * KB, cpuMs: 3 }, // 쓰기 1 + 고친 뒤 다시 받기 2
  doorCpuMs: 1.5, // 문 하나의 CPU(틀 0.2 ~ 0.5ms 실측 + JSON · 검사 · 여유)
  loginsPerPersonDay: 0.2, // 로그인 유지(30일)라 드물게 — 기기 바뀜 · 로그아웃
  hashCpuMs: 180, // 비밀번호 지문 한 번(2^16 · D10-B2)
  photosPerDay: 10, // 사진 올리기(한 장 = 문 2번 + 저장소 쓰기 4 · 사본 CPU 300ms)
  photoCpuMs: 300,
  imagesPerScreen: 6, // 화면 하나의 사진 읽기(저장소 읽기 · 같은 시간 창은 같은 주소라 브라우저가 기억)
  isrRoutes: { real: 10, busy: 30, top: 30 }, // 한 시간에 새로 그려지는 정적 화면 수(ISR · 한 시간마다)
  pollPerHour: 4, // 켜 둔 탭: 종 숫자 15분마다(NOTI_POLL)
  deploysPerMonth: 8, // 업데이트 직전 자동 백업(배포마다 자료 묶음 한 번 읽기)
};

function month(s, m) {
  const d = 30;
  const memberEntries = s.people * s.entries;
  const inScreens = memberEntries * s.screens;
  const guestEntries = s.guestScreens / 2;
  const guestScreens = s.guestScreens / 2;
  const idleCalls = s.people * s.idleHours * GUESS.pollPerHour;
  const snapshot = (m === big ? db.big.snapshotBytes : db.small.snapshotBytes);
  // A — DB에서 나가는 양
  const A =
    d *
      (memberEntries * m.memberEntry.dbBytes +
        inScreens * m.screen.dbBytes +
        guestEntries * m.guestEntry.dbBytes +
        guestScreens * m.screen.dbBytes +
        s.buttons * GUESS.button.dbBytes +
        idleCalls * 0.6 * KB +
        1 * MB) + // 날마다 도는 일(정리 · 알림 · 저장소 훑기의 DB 몫 — 어림)
    4 * snapshot + // 주마다 자동 백업(바뀐 것이 있을 때)
    GUESS.deploysPerMonth * snapshot;
  // B — 서버 호출(문 · 예약 · ISR 다시 그리기)
  // 서버 호출 = 브라우저가 실제로 보낸 문 요청 수(여러 읽기 문은 한 번에 묶여 하나 — B16)
  const calls =
    d * (memberEntries * web.memberEntryWarm.doors + inScreens * web.screen.doors + guestEntries * web.guestEntryCold.doors + guestScreens * web.screen.doors + s.buttons * GUESS.button.calls + idleCalls + GUESS.photosPerDay * 2 + 1) +
    GUESS.isrRoutes[s.key] * 24 * d;
  const doorRuns = d * (memberEntries * m.memberEntry.calls + inScreens * m.screen.calls + guestEntries * m.guestEntry.calls + guestScreens * m.screen.calls + s.buttons * GUESS.button.calls + idleCalls);
  // B2 — CPU(시간)
  const cpuMs = doorRuns * GUESS.doorCpuMs + d * (s.people * GUESS.loginsPerPersonDay * GUESS.hashCpuMs + GUESS.photosPerDay * GUESS.photoCpuMs) + GUESS.isrRoutes[s.key] * 24 * d * 50;
  // B3 — Vercel 요청(화면 파일 · RSC · 미리 받기 · 문 전부)
  const reqs = (pre) =>
    d *
    (memberEntries * (web.memberEntryWarm.req - (pre ? 0 : web.memberEntryWarm.pre)) +
      inScreens * web.screenWarm.req +
      guestEntries * (web.guestEntryCold.req - (pre ? 0 : web.guestEntryCold.pre)) +
      guestScreens * (web.screen.req - (pre ? 0 : web.screen.pre)) +
      s.buttons * GUESS.button.calls +
      idleCalls);
  // 보내는 양(Fast Data Transfer)
  const fdt = d * (memberEntries * web.memberEntryWarm.bytes + inScreens * web.screenWarm.bytes + guestEntries * web.guestEntryCold.bytes + guestScreens * web.screen.bytes);
  // 서버 → 화면(Fast Origin Transfer — 문의 답)
  const fot = d * (memberEntries * m.memberEntry.outBytes + inScreens * m.screen.outBytes + guestEntries * m.guestEntry.outBytes + guestScreens * m.screen.outBytes + s.buttons * GUESS.button.outBytes);
  // R2
  const r2Reads = d * (inScreens + guestScreens + memberEntries + guestEntries) * GUESS.imagesPerScreen * 0.3; // 같은 주소는 브라우저가 기억 — 새로 받는 몫 30%로 어림
  const r2Writes = d * GUESS.photosPerDay * 4 + 4 + GUESS.deploysPerMonth + d * 2;
  return { A, calls, cpuH: cpuMs / 3_600_000, reqs: reqs(true), reqsNoPrefetch: reqs(false), fdt, fot, r2Reads, r2Writes };
}

const LIMITS = { A: 5 * GB, calls: 1_000_000, cpuH: 4, reqs: 1_000_000, fdt: 100 * GB, fot: 10 * GB, r2Reads: 10_000_000, r2Writes: 1_000_000 };
const TARGET = { A: 0.6, calls: 0.4, cpuH: 0.4, reqs: 0.4, fdt: 0.4, fot: 0.4, r2Reads: 0.4, r2Writes: 0.4 };
const fmt = (k, v) => (k === "A" || k === "fdt" || k === "fot" ? (v >= GB ? `${(v / GB).toFixed(2)}GB` : `${(v / MB).toFixed(0)}MB`) : k === "cpuH" ? `${v.toFixed(2)}시간` : Math.round(v).toLocaleString("ko-KR"));
const pct = (k, v) => `${((v / LIMITS[k]) * 100).toFixed(0)}%`;
const NAMES = {
  A: "A · Supabase DB에서 나가는 양(5GB)",
  calls: "B · Vercel 서버 호출(100만)",
  cpuH: "B2 · Vercel CPU(4시간)",
  reqs: "B3 · Vercel 요청 수(100만)",
  fdt: "Vercel 보내는 양(100GB)",
  fot: "Vercel 서버 → 화면(10GB)",
  r2Reads: "G · R2 읽기(1,000만)",
  r2Writes: "G · R2 쓰기(100만)",
};

const out = [];
out.push(`## 잰 값(작업 공간 · 진짜 서버 빌드 + PostgreSQL 16 · ${new Date().toISOString().slice(0, 10)})`);
out.push("");
out.push("| 무엇 | 시험 자료 홈 | 큰 홈(글 1,000 · 로그 3만 줄) |");
out.push("|---|---|---|");
const kb = (b) => `${(b / KB).toFixed(1)}KB`;
out.push(`| 멤버가 들어올 때(화면 틀 + 홈) | 문 ${small.memberEntry.calls}번 · DB ${kb(small.memberEntry.dbBytes)} | 문 ${big.memberEntry.calls}번 · DB ${kb(big.memberEntry.dbBytes)} |`);
out.push(`| 손님이 들어올 때 | 문 ${small.guestEntry.calls}번 · DB ${kb(small.guestEntry.dbBytes)} | 문 ${big.guestEntry.calls}번 · DB ${kb(big.guestEntry.dbBytes)} |`);
out.push(`| 홈 안에서 옮긴 화면 하나(평균) | 문 ${small.screen.calls.toFixed(1)}번 · DB ${kb(small.screen.dbBytes)} | 문 ${big.screen.calls.toFixed(1)}번 · DB ${kb(big.screen.dbBytes)} |`);
out.push(`| 포스팅 목록(홈 안에서) | DB ${kb(small.list.dbBytes)} | DB ${kb(big.list.dbBytes)}(글 1,000개 한 게시판) |`);
out.push(`| 자동 백업 한 번이 읽는 자료 묶음 | ${(db.small.snapshotBytes / MB).toFixed(2)}MB | ${(db.big.snapshotBytes / MB).toFixed(2)}MB · DB 전체 ${(db.big.dbBytes / MB).toFixed(1)}MB(우리 표 ${(db.big.appBytes / MB).toFixed(1)}MB) |`);
out.push(`| 브라우저 요청 — 멤버가 다시 들어올 때(화면 파일은 기억) | ${web.memberEntryWarm.req}개(서버 문 ${web.memberEntryWarm.doors} · 미리 받기 ${web.memberEntryWarm.pre}) · ${kb(web.memberEntryWarm.bytes)} | |`);
out.push(`| 브라우저 요청 — 손님이 처음 들어올 때 | ${web.guestEntryCold.req}개(서버 문 ${web.guestEntryCold.doors} · 미리 받기 ${web.guestEntryCold.pre}) · ${kb(web.guestEntryCold.bytes)} | |`);
out.push(`| 브라우저 요청 — 홈 안에서 옮긴 화면 하나(그 화면을 처음 열 때) | ${web.screen.req.toFixed(1)}개(서버 문 ${web.screen.doors.toFixed(1)} · 미리 받기 ${web.screen.pre.toFixed(1)}) · ${kb(web.screen.bytes)} | |`);
out.push(`| 브라우저 요청 — 홈 안에서 옮긴 화면 하나(화면 파일을 기억하는 멤버) | ${web.screenWarm.req.toFixed(1)}개 · ${kb(web.screenWarm.bytes)} | |`);
out.push("");
for (const [label, m] of [["시험 자료 홈", small], ["큰 홈", big]]) {
  out.push(`## 한 달 계산표 — ${label}의 숫자로`);
  out.push("");
  out.push(`| 한도 | ${SCENARIOS.map((s) => s.name).join(" | ")} |`);
  out.push(`|---|${SCENARIOS.map(() => "---").join("|")}|`);
  const res = SCENARIOS.map((s) => month(s, m));
  for (const k of Object.keys(NAMES)) {
    out.push(
      `| ${NAMES[k]} | ${res
        .map((r) => {
          const v = r[k];
          const over = v / LIMITS[k] > TARGET[k];
          const extra = "";
          return `${fmt(k, v)} (${pct(k, v)})${over ? " **⚠ 목표 넘음**" : ""}${extra}`;
        })
        .join(" | ")} |`,
    );
  }
  out.push("");
}
out.push("어림으로 넣은 것(재지 못함): " + JSON.stringify(GUESS));
console.log(out.join("\n"));
