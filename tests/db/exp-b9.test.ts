import { afterAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { LOG_CHUNK } from "@/lib/config/limits";
import type { LogLine, LogView } from "@/lib/data/log";
import type { LogDetail, LogParts } from "@/lib/data/types";
import { TIDY_0, buildLines } from "@/lib/log/build";
import { parseLogText } from "@/lib/log/dom";
import { packLog } from "@/lib/log/parts";
import { groupsOf } from "@/lib/log/raw";
import { _setHashCostForTests } from "@/lib/server/password";
import { logItemsOf } from "@/features/boards/session/log/useLogItems";
import { sendParts } from "@/features/boards/session/log/import/send";
import { KB, doorMeter } from "../budget/meter";
import { SEED_HASH_LOGN } from "../seed/seedDb";
import { browserKit } from "./browser";
import { connect } from "./helpers";

/**
 * 실험 15 + 24 문서 9장의 "로그 묶음 시험" — 실제 긴 로그(코코포리아 [전체] 탭 파일)를 묶음으로 넣어 재 봐요(백엔드 B9 · D10-B9 4장).
 *
 * - **실제 로그 파일은 저장소에 없어요**(실제 대사가 들어 있어서). 작업 공간에서만: `LOG_SAMPLE=<파일 경로> npm run test:db -- tests/db/exp-b9.test.ts`.
 *   값이 없으면 건너뛰어요(자동 시험에서도). 파일을 읽으려면 DOMParser가 있어야 해서 그때만 jsdom을 따로 깔아 써요(npm i --no-save jsdom — 엔진의 묶음에는 안 넣음).
 * - 찍는 것은 **숫자뿐**이에요(줄 수 · 크기 · 시간). 줄 글 · 화자 이름은 찍지 않아요.
 * - 재는 것: DB 크기(묶음 · 줄마다 저장과 견줌) · 저절로 눌러 담는 비율 · 처음 받는 양 · 전체를 나눠 받는 횟수 · 찾기 빠르기 · 다시 묶는 시간 · 가져오기 호출 수.
 */
const FILE = process.env.LOG_SAMPLE;
const sql = connect(4);
afterAll(() => sql.end());
_setHashCostForTests(SEED_HASH_LOGN);
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

async function withDom<T>(fn: () => T): Promise<T> {
  const name = "jsdom";
  const { JSDOM } = (await import(/* @vite-ignore */ name)) as { JSDOM: new () => { window: { DOMParser: unknown } } };
  const g = globalThis as unknown as { DOMParser?: unknown };
  const before = g.DOMParser;
  g.DOMParser = new JSDOM().window.DOMParser;
  try {
    return fn();
  } finally {
    g.DOMParser = before;
  }
}
const mb = (n: number) => `${(n / 1024 / 1024).toFixed(2)}MB`;
const kb = (n: number) => `${(n / KB).toFixed(1)}KB`;
const ms = (t0: number) => `${(performance.now() - t0).toFixed(0)}ms`;

describe.skipIf(!FILE)("실험 15 — 실제 긴 로그로 묶음 저장 재기(작업 공간에서만)", () => {
  it("크기 · 눌러 담기 · 처음 받는 양 · 나눠 받기 · 찾기 · 다시 묶기", async () => {
    const out: string[] = [];
    const text = readFileSync(FILE!, "utf8");
    out.push(`파일 ${mb(Buffer.byteLength(text))}`);
    let t0 = performance.now();
    const parsed = await withDom(() => parseLogText("sample.html", Buffer.byteLength(text), text));
    out.push(`읽기 ${ms(t0)} · 메시지 ${parsed.msgs.length}개 · 형식 ${parsed.from}`);
    const groups = Object.fromEntries(groupsOf(parsed.msgs).map((g) => [g.label, g.pick]));
    const built = buildLines(parsed.msgs, groups, TIDY_0, {});
    const lines: LogLine[] = built.lines.map((l, i) => { const { key, ...rest } = l; void key; return { ...rest, ord: i }; });
    const main = lines.filter((l) => l.tab === "main").length;
    const textBytes = lines.reduce((a, l) => a + Buffer.byteLength(l.text), 0);
    out.push(`줄 ${lines.length}(메인 ${main} · 잡담 ${lines.length - main} · 뺀 줄 ${built.drop}) · 글자만 ${mb(textBytes)}`);

    // ① 묶기
    t0 = performance.now();
    const pack = packLog(lines);
    out.push(`묶기 ${ms(t0)} · 묶음 ${pack.chunks.length}개(메인 ${pack.chunks.filter((c) => c.tab === "main").length} · 잡담 ${pack.chunks.filter((c) => c.tab === "chat").length}) · 글로 적은 크기 합 ${mb(pack.chunks.reduce((a, c) => a + c.bytes, 0))} · 가장 큰 묶음 ${kb(Math.max(...pack.chunks.map((c) => c.bytes)))}`);

    // ② 가져오기(진짜 문으로 — 쓴 사람 멤버 1 · 로그 없는 세션) — 호출 수 · 시간
    const m1 = new Browser();
    await m1.signIn("member1");
    const send = sendParts(lines.map((l) => { const { ord, ...rest } = l; void ord; return rest; }));
    t0 = performance.now();
    const begin = await m1.call("log_import_begin", "p-session-3", { total: lines.length });
    const token = (begin.body.data as { token: string }).token;
    for (const p of send) expect((await m1.call("log_import_part", token, p)).body.ok).toBe(true);
    const view: Partial<LogView> = { mode: "script", chat: "fold", dice: "min", dice_color: "theme" };
    const fin = await m1.call("log_import_finish", token, { speakers: [], view: { ...view, font: null, size: null, lh: null, gap: null, same: null, side: null, align: null }, from: "ccfolia" });
    expect(fin.body.ok).toBe(true);
    out.push(`가져오기 호출 ${send.length + 2}번(줄 조각 ${send.length}) · ${ms(t0)}`);

    // ③ DB 크기 — 묶음(눌러 담은 크기) · 표 전체
    const [z] = await sql`
      select sum(pg_column_size(lines))::bigint as stored, sum(bytes)::bigint as raw, count(*)::int as n
      from app.log_chunks where post_id = 'p-session-3'`;
    const stored = Number(z!.stored);
    const raw = Number(z!.raw);
    out.push(`묶음 칸(눌러 담은 것) ${mb(stored)} / 글로 적은 것 ${mb(raw)} → ${((1 - stored / raw) * 100).toFixed(0)}% 줄어듦`);
    await sql`vacuum analyze app.log_chunks`;
    const [t] = await sql`select pg_total_relation_size('app.log_chunks')::bigint as all_, pg_indexes_size('app.log_chunks')::bigint as idx`;
    out.push(`log_chunks 표 전체(시험 자료 포함) ${mb(Number(t!.all_))} · 색인 ${kb(Number(t!.idx))}`);

    // ④ 견주기 — 줄마다 한 줄씩 저장했다면(D3 5-4의 처음 설계 · 임시 표에 넣었다 지움)
    await sql`create table if not exists public.exp_lines (post_id text, ord int, at text, tab text, who text, kind text, text text, extra jsonb, primary key (post_id, ord))`;
    for (let i = 0; i < lines.length; i += 1000) {
      const rows = lines.slice(i, i + 1000).map((l) => ({ post_id: "x", ord: l.ord, at: l.at, tab: l.tab, who: l.who, kind: l.kind, text: l.text, extra: l.dice || l.stat || l.chapter !== undefined ? sql.json({ dice: l.dice, stat: l.stat, chapter: l.chapter } as never) : null }));
      await sql`insert into public.exp_lines ${sql(rows)}`;
    }
    await sql`vacuum analyze public.exp_lines`;
    const [pl] = await sql`select pg_total_relation_size('public.exp_lines')::bigint as all_, pg_indexes_size('public.exp_lines')::bigint as idx`;
    out.push(`(견줌) 줄마다 저장했다면 ${mb(Number(pl!.all_))} · 그 가운데 색인 ${mb(Number(pl!.idx))}`);
    await sql`drop table public.exp_lines`;

    // ⑤ 로그 열기 · 나눠 받기(손님 · 처음 모습 대로 잡담 접기 / 잡담 빼기)
    const g = new Browser();
    for (const chat of ["fold", "hide"] as const) {
      await sql`update app.posts set data = jsonb_set(data, '{log_view,chat}', to_jsonb(${chat}::text)) where id = 'p-session-3'`;
      const m = doorMeter();
      metering = m;
      t0 = performance.now();
      const open = (await g.call("get_log", "p-session-3")).body;
      const first = { ...m.used };
      const openMs = performance.now() - t0;
      const head = open.data as LogDetail;
      m.reset();
      let calls = 0;
      const have = new Set(head.loaded);
      const all: LogLine[] = [...head.lines];
      t0 = performance.now();
      for (;;) {
        const next = head.parts.filter((p) => !have.has(p.key)).map((p) => p.key).slice(0, LOG_CHUNK.perCall);
        if (!next.length) break;
        const r = (await g.call("get_log_parts", "p-session-3", head.rev, next)).body;
        calls++;
        for (const p of (r.data as LogParts).parts) {
          have.add(p.key);
          all.push(...p.lines);
        }
      }
      metering = null;
      out.push(
        `[잡담 ${chat}] 열기: 호출 1번 · DB 물음 ${first.queries}번 · DB에서 ${kb(first.dbBytes)} · 브라우저로 ${kb(first.outBytes)} · ${openMs.toFixed(0)}ms · 처음 줄 ${head.lines.length} / 나머지 다 받기: 호출 ${calls}번 · DB에서 ${kb(m.used.dbBytes)} · 브라우저로 ${kb(m.used.outBytes)} · ${ms(t0)}`,
      );
      expect(all.length).toBe(lines.length);
    }

    // ⑥ 찾기(브라우저에서 · 로그 보기와 같은 계산) · 다시 묶기
    const q = lines[Math.floor(lines.length / 2)]!.text.slice(0, 2) || "가";
    t0 = performance.now();
    const found = logItemsOf(lines, [], { chat: "fold" }, q);
    out.push(`찾기(전체 ${lines.length}줄) ${ms(t0)} · 찾은 곳 ${found.hits.length}`);
    t0 = performance.now();
    packLog(lines.map((l, i) => (i === 100 ? { ...l, text: `${l.text} 고침` } : l)));
    out.push(`줄 하나를 고친 뒤 처음부터 다시 묶기 ${ms(t0)}`);

    // 시험 자료로 돌려놔요
    await sql`delete from app.log_chunks where post_id = 'p-session-3'`;
    await sql`delete from app.log_heads where post_id = 'p-session-3'`;
    console.log(`\n[실험 15 · 실제 로그]\n${out.join("\n")}\n`);
  }, 300_000);
});
