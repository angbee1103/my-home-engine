import { afterAll, describe, expect, it } from "vitest";
import { OUR_SCHEMAS } from "../../db/checks.mjs";
import { connect } from "./helpers";

/**
 * DB 크기 재기(24 문서 3-4 "빈 홈의 DB 크기와 색인 몫") — 묶음마다 표가 늘 때 같이 봐요.
 * 여기서 재는 것은 **우리 표(안쪽 방)**의 몫이에요. Supabase가 처음부터 깔아 두는 자리는 시험용 홈의 사용량 화면에서 봐요(B16).
 */
const sql = connect(1);
afterAll(() => sql.end());

describe("DB 크기", () => {
  it("우리 표의 크기와 색인 몫을 재요(시험 자료가 든 모습)", async () => {
    // 앞의 시험들이 쓰고 지우며 남긴 빈자리(지운 줄)를 먼저 치워요 — 시험 차례에 따라 부푼 크기를 재지 않게(백엔드 B6)
    const ours = await sql`
      select format('%I.%I', n.nspname, c.relname) as name
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${OUR_SCHEMAS}) and c.relkind = 'r'`;
    if (ours.length) await sql.unsafe(`vacuum full ${ours.map((r) => r.name as string).join(", ")}`);
    const rows = await sql`
      select n.nspname || '.' || c.relname as name,
        pg_total_relation_size(c.oid)::int as total,
        pg_indexes_size(c.oid)::int as idx,
        (select reltuples::int from pg_class where oid = c.oid) as est
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p')
      order by 2 desc`;
    const total = rows.reduce((a, r) => a + (r.total as number), 0);
    const idx = rows.reduce((a, r) => a + (r.idx as number), 0);
    const db = (await sql`select pg_database_size(current_database())::bigint as db`)[0]!.db as number;
    console.log(
      `[DB 크기] 우리 표 ${rows.length}개 · 합 ${Math.round(total / 1024)}KB(그 가운데 색인 ${Math.round(idx / 1024)}KB = ${Math.round((idx / Math.max(total, 1)) * 100)}%) · DB 전체 ${(Number(db) / 1024 / 1024).toFixed(1)}MB` +
        `\n` +
        rows.map((r) => `  ${r.name}: ${Math.round((r.total as number) / 1024)}KB(색인 ${Math.round((r.idx as number) / 1024)}KB)`).join("\n"),
    );
    // 시험 자료(사람 열넷 · 게시판 열둘 · 글 백여 개 — B4부터)가 든 우리 표는 3MB에 못 미쳐야 해요.
    // 거의 다 표 하나의 바닥 몫(표 · 색인마다 16KB쯤)이에요. 넘으면 무엇이 커졌는지 봐요(B3까지는 1MB였어요 — 표 9개 · 사람만).
    // B12(표 40개 · 2016 ~ 2048KB)에서 2MB에 닿아 3MB로 올렸어요 — 늘어난 것은 표 셋 · 색인 넷의 바닥 몫뿐(D10-B12 4장). 표는 V1 끝까지 일곱 개쯤 더 생겨요
    // W4-①(세계형 표가 서른 개를 넘음 · 표 여섯 · 색인 열여섯이 더해짐 — 3.13MB)에서 3MB를 넘어 4MB로 올렸어요 — 늘어난 것은 빈 표 · 색인의 바닥 몫뿐(D11-W4-1 결과 3장)
    // W8-①-나(걸린 상태이상 표 하나 · 색인 셋 — 4.02MB)에서 4MB를 넘어 5MB로 올렸어요 — 늘어난 것은 빈 표 · 색인의 바닥 몫뿐(D11-W8-1b)
    expect(total).toBeLessThan(5 * 1024 * 1024);
  });
});
