/**
 * 빌드할 때 DB 변경을 적용하고 점검해요(package.json의 build가 next build보다 먼저 불러요).
 *
 * - 가짜 자료 빌드(NEXT_PUBLIC_DATA_SOURCE가 server가 아님)면 아무것도 안 하고 넘어가요 — main 주소 · 다른 가지의 미리보기.
 * - 진짜 자료 빌드면: DB 주소 모양 확인 → 빠진 변경 적용 → 잠금 규칙 · 바깥 권한 점검. 하나라도 틀리면 빌드가 멈춰요(실험 1 · 5).
 * - 기록에는 주소 · 비밀번호를 찍지 않아요. 어느 칸이 틀렸는지만 쉬운 말로 찍어요.
 *
 * 쓰는 환경 값(이름만 — 값은 Vercel에만):
 *   POSTGRES_URL_NON_POOLING  변경을 적용할 주소(세션 모드 5432). 없으면 POSTGRES_URL을 써요.
 *   POSTGRES_URL              서버가 평소에 쓰는 주소(거래 모드 6543) — 여기서는 닿는지만 봐요.
 */

import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { dbSsl } from "../../db/ca.mjs";
import { runChecks } from "../../db/checks.mjs";
import { MigrateError, applyMigrations, diagnoseUrl, explainConnectError, listMigrations } from "../../db/runner.mjs";
import { homeUrl } from "./homeUrl.mjs";
import { installedHome, pendingIds, recordUpdateBackup, takeUpdateBackup } from "./autoBackup.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const say = (line) => console.log(`[DB] ${line}`);
const KIND = { pooler_tx: "풀러 · 거래 모드(6543)", pooler_session: "풀러 · 세션 모드(5432)", direct: "직접 연결", local: "이 컴퓨터", other: "그 밖", none: "없음" };

function stop(lines) {
  for (const l of lines) console.error(`[DB] ✗ ${l}`);
  console.error("[DB] 빌드를 멈춰요. 위 줄을 고친 뒤 다시 배포해 주세요.");
  process.exit(1);
}

// 암호화 + 인증서 확인(상대가 진짜 DB인지)을 켜요 — 서버(lib/server/db.ts)와 같은 설정(db/ca.mjs · 27 문서 2장 다).
// 확인에 실패하면 여기서 빌드가 멈춰요(변경은 하나도 적용 안 함 · 돌고 있던 배포는 그대로).
function connect(url) {
  return postgres(url, { max: 1, prepare: false, idle_timeout: 5, connect_timeout: 15, ssl: dbSsl(url), onnotice: () => {} });
}

async function main() {
  if (process.env.NEXT_PUBLIC_DATA_SOURCE !== "server") {
    say("가짜 자료 빌드라 DB 변경은 건너뛰어요.");
    return;
  }
  const engine = /ENGINE_VERSION = "([^"]+)"/.exec(readFileSync(join(root, "lib/config/keys.ts"), "utf8"))?.[1] ?? "?";
  const migName = process.env.POSTGRES_URL_NON_POOLING ? "POSTGRES_URL_NON_POOLING" : "POSTGRES_URL";
  const migUrl = process.env[migName];
  const d = diagnoseUrl(migUrl);
  if (d.kind === "none") stop([`진짜 자료 빌드인데 DB 주소가 없어요 — Vercel 환경 값 ${migName} 칸을 채워 주세요(POSTGRES_URL_NON_POOLING과 POSTGRES_URL 둘 다)`]);
  say(`변경을 적용할 주소(${migName}): ${KIND[d.kind]}`);
  for (const n of d.notes) say(`  · ${n}`);
  if (!d.ok) stop([`${migName} 값의 모양이 맞지 않아요`]);

  const sql = connect(migUrl);
  try {
    try {
      await sql`select 1`;
    } catch (err) {
      stop([`${migName} 주소로 DB에 닿지 못했어요: ${explainConnectError(err)}`]);
    }
    // 업데이트 직전 자동 백업(B15 · CLAUDE.md 9장) — 새 변경이 있고 설치가 끝난 홈이면, 변경을 적용하기 전에 지금 홈을 사진 저장소에 남겨요.
    // 남기지 못하면 빌드를 멈춰요(백업 없이 DB를 바꾸지 않아요)
    const dir = join(root, "db/migrations");
    const pending = await pendingIds(sql, listMigrations(dir));
    let made = null;
    if (pending.length && (await installedHome(sql))) {
      try {
        made = await takeUpdateBackup(sql, process.env, { engine });
        say(`업데이트 직전 백업을 남겼어요(변경 ${pending.length}개를 적용하기 전 · ${Math.max(1, Math.round(made.bytes / 1024))}KB)`);
      } catch (e) {
        stop([String(e?.message ?? e).slice(0, 300), "변경은 하나도 적용하지 않았어요 — 지금 홈은 그대로예요"]);
      }
    }
    const res = await applyMigrations(sql, { dir, engine, log: say });
    say(res.applied.length ? `새로 적용한 변경 ${res.applied.length}개 · 지금 ${res.latest}번까지` : `새로 적용할 변경이 없어요 · 지금 ${res.latest}번까지`);
    // 세계형 실시간의 채널 잠금 규칙 — 빌드마다 한 번 더 봐요(실시간을 나중에 켠 프로젝트도 다시 배포하면 달리게). 안 달려도 빌드는 이어가요
    const [rt] = await sql`select app.w_rt_setup() as r`;
    say(`세계형 실시간의 잠금 규칙: ${rt.r === "ok" ? "달려 있어요" : rt.r === "absent" ? "이 DB에는 실시간이 없어요(세계의 새 글은 [새 글 보기]로 받아요)" : `달지 못했어요(${rt.r}) — 제어판 › 멤버 › 세계형 › [실시간 확인]에서 다시 봐 주세요`}`);
    // 제때 오는 알림(세계형 W7-③) — DB의 1분 예약을 켜요. 우리 서버를 부를 때 보여 줄 비밀 값은 여기서 한 번 만들고(DB에만 · 기록에 안 찍어요), 안 켜져도 빌드는 이어가요
    await sql`insert into app.home_secrets (name, value) values ('wake_key', ${randomBytes(32).toString("base64url")}) on conflict (name) do nothing`;
    const [wk] = await sql`select app.w_wake_setup(${homeUrl(process.env)}) as r`;
    say(`세계형의 제때 오는 알림(1분 예약): ${wk.r === "ok" ? "켜져 있어요" : wk.r === "nourl" ? "이 홈의 주소를 몰라서 껐어요" : wk.r === "absent" ? "이 DB에는 예약 기능이 없어요" : `켜지 못했어요(${wk.r})`}${wk.r === "ok" ? "" : " — 끝난 것은 누가 그 세계를 열 때 알려요"}`);
    if (made) {
      const keep = Number(/beforeUpdate: (\d+)/.exec(readFileSync(join(root, "lib/config/limits.ts"), "utf8"))?.[1] ?? "3");
      try {
        const gone = await recordUpdateBackup(sql, made, { keep });
        say(`자동 백업 목록에 적었어요${gone ? ` · 오래된 업데이트 직전 백업 ${gone}개 정리` : ""}`);
      } catch (e) {
        // 파일은 저장소에 남아 있어요(목록에 없는 자동 백업 파일은 날마다 도는 일이 2시간 뒤 지워요) — 빌드는 이어가요
        say(`  · 자동 백업 목록에 적지 못했어요(${e?.code ?? "코드 없음"}) — 이번 업데이트 직전 백업은 되돌리기 목록에 안 보여요`);
      }
    }

    const exposed = JSON.parse(readFileSync(join(root, "db/exposed.json"), "utf8"));
    const report = await runChecks(sql, exposed);
    say(`점검: 표 ${report.counts.tables}개 · 잠금 규칙이 꺼진 표 ${report.counts.rls_off}개 · 함수 ${report.counts.functions}개 · 읽기 규칙 ${report.counts.policies}개 · 안쪽 읽기 표 ${report.counts.inner_tables}개`);
    if (!report.ok) stop(report.problems.map((p) => p.text));
    say("점검 통과 — 바깥 열쇠로 닿는 표 · 함수는 목록에 적힌 것뿐이고, 안쪽 읽기 역할은 목록의 표만 읽어요(쓰기 0).");
  } catch (err) {
    if (err instanceof MigrateError) stop([err.message]);
    // DB가 낸 오류 글에는 주소가 없지만, 어느 변경에서 났는지 알 수 있게 코드 · 글만 찍어요
    stop([`변경을 적용하다 오류가 났어요(${err?.code ?? "코드 없음"}): ${String(err?.message ?? err).slice(0, 300)}`]);
  } finally {
    await sql.end({ timeout: 5 });
  }

  // 서버가 평소에 쓰는 주소도 닿는지(값이 따로 있을 때만) — 실험 1의 둘째 줄: 거래 모드 주소로도 변경을 적용할 수 있는지 같이 봐요
  const runUrl = process.env.POSTGRES_URL;
  if (runUrl && runUrl !== migUrl) {
    const r = diagnoseUrl(runUrl);
    say(`서버가 평소에 쓸 주소(POSTGRES_URL): ${KIND[r.kind]}`);
    for (const n of r.notes) say(`  · ${n}`);
    if (!r.ok) stop(["POSTGRES_URL 값의 모양이 맞지 않아요"]);
    const run = connect(runUrl);
    try {
      await run`select 1`;
      // 없던 일로 돌리는 거래 안에서 표를 만들었다 지워 봐요(실제로 남는 것은 없어요)
      let ddl = "됨";
      try {
        await run.begin(async (tx) => {
          await tx.unsafe("create table app._probe_b0 (n int); drop table app._probe_b0;");
          throw new Error("rollback-on-purpose");
        });
      } catch (e) {
        if (String(e?.message) !== "rollback-on-purpose") ddl = `안 됨(${e?.code ?? "코드 없음"})`;
      }
      say(`  · 닿았어요 · 이 주소로 변경 적용: ${ddl}`);
    } catch (err) {
      stop([`POSTGRES_URL 주소로 DB에 닿지 못했어요: ${explainConnectError(err)}`]);
    } finally {
      await run.end({ timeout: 5 });
    }
  } else if (!runUrl) {
    stop(["POSTGRES_URL(서버가 평소에 쓰는 주소 · 거래 모드 6543) 칸이 비어 있어요"]);
  }
}

await main();
