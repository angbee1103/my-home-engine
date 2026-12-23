import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { OUR_SCHEMAS, runChecks } from "../../db/checks.mjs";
import { DOORS } from "@/lib/server/doors";
import { SHEET } from "../access/sheet";
import { SERVER_READS } from "../access/serverReads";
import { TABLES } from "../access/tables";
import { PEOPLE, peopleOf, type Line } from "../access/types";
import { ROOT, asOutside, connect, type OutsideRole } from "./helpers";

/**
 * 정답지를 DB에 돌려요(D7 8장) — 이 파일은 "바깥 열쇠로 표를 직접"(via rls)과 목록 견주기(via meta) 줄을 맡아요.
 * 서버 문(api) · can() · 가짜 문(fake)으로 도는 줄은 첫 문이 생기는 B2에서 같은 정답지에 붙여요.
 */
const sql = connect(2);
afterAll(() => sql.end());

/** 사람 → 바깥 열쇠의 역할과 로그인 표시. 손님 = 로그인 표시 없음(anon) · 그 밖 = 로그인한 사람(authenticated) */
function outsideOf(who: (typeof PEOPLE)[number]): { role: OutsideRole; claims: Record<string, unknown> } {
  if (who === "guest") return { role: "anon", claims: { role: "anon" } };
  return { role: "authenticated", claims: { role: "authenticated", sub: `00000000-0000-4000-8000-${String(PEOPLE.indexOf(who)).padStart(12, "0")}` } };
}

async function dbTables(): Promise<string[]> {
  const rows = await sql`
    select n.nspname || '.' || c.relname as name
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p')
      and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e')
    order by 1`;
  return rows.map((r) => r.name as string);
}

const targetsOf = async (line: Line) => (line.target === "table:*" ? await dbTables() : [line.target.replace(/^table:/, "")]);
const lines = (via: string, action: string) => SHEET.filter((l) => l.via.includes(via as never) && l.action === action);

describe("정답지 — 모양", () => {
  it("줄 번호가 겹치지 않고, 줄마다 쉬운 말 한 줄이 있어요", () => {
    const ids = SHEET.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SHEET.every((l) => l.say.length > 5 && l.via.length > 0 && l.since.length > 0)).toBe(true);
  });
});

describe("정답지 — 바깥 열쇠로 표를 직접(rls)", () => {
  it.each(lines("rls", "table.select"))("$id 읽기: $say", async (line) => {
    const who = peopleOf(line);
    const probes: Array<{ label: string; role: OutsideRole; claims: Record<string, unknown> | null }> = who.map((w) => ({ label: w, ...outsideOf(w) }));
    if (line.who === "outside") probes.push({ label: "service_role", role: "service_role", claims: { role: "service_role" } });
    for (const table of await targetsOf(line)) {
      for (const p of probes) {
        const got = await asOutside(sql, p.role, p.claims, (tx) => tx.unsafe(`select * from ${table} limit 5`));
        const zero = got.kind === "denied" || got.rows.length === 0;
        expect(zero, `${line.id} ${p.label} → ${table}: ${got.kind === "rows" ? `${got.rows.length}줄이 읽혔어요` : ""}`).toBe(line.expect === "rows0");
      }
    }
  });

  it.each(lines("rls", "table.write"))("$id 쓰기: $say", async (line) => {
    const who = peopleOf(line);
    const probes = [...who.map((w) => ({ label: w as string, ...outsideOf(w) })), { label: "service_role", role: "service_role" as const, claims: { role: "service_role" } }];
    for (const table of await targetsOf(line)) {
      for (const p of probes) {
        for (const stmt of [`insert into ${table} default values`, `update ${table} set (tableoid) = row(tableoid) where false`, `delete from ${table}`, `truncate ${table}`]) {
          // update는 "아무 칸이나"를 표마다 알 수 없어서 권한만 보는 꼴로 — 권한이 없으면 where 전에 거절돼요
          const ask = stmt.startsWith("update") ? `update ${table} set ${await firstColumn(table)} = ${await firstColumn(table)}` : stmt;
          const got = await asOutside(sql, p.role, p.claims, (tx) => tx.unsafe(ask)).catch((e: { code?: string }) => ({ kind: "other" as const, code: e.code ?? "?" }));
          expect(got.kind, `${line.id} ${p.label} → ${ask}: 거절이 아니에요(${"code" in got ? got.code : "됨"})`).toBe("denied");
        }
      }
    }
  });
});

async function firstColumn(table: string): Promise<string> {
  const [schema, name] = table.split(".");
  const rows = await sql`select column_name from information_schema.columns where table_schema = ${schema!} and table_name = ${name!} order by ordinal_position limit 1`;
  return rows[0]!.column_name as string;
}

function* walk(dir: string): Generator<string> {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) yield* walk(p);
    else yield p;
  }
}

describe("정답지 — 빠진 곳 찾기(meta)", () => {
  it("L2: DB의 표 ↔ 정답지의 표 목록이 같고, 잠금 규칙 · 바깥 권한 점검이 0이에요", async () => {
    expect(lines("meta", "meta.tables").length).toBe(1);
    expect(await dbTables()).toEqual(TABLES.map((t) => t.name).sort());
    // V1은 바깥 열쇠로 직접 읽는 표가 없어요(D10 2장 ④). 여는 표가 생기면 db/exposed.json · 이 목록 · 정답지 줄이 같이 바뀌어야 해요
    const exposed = JSON.parse(readFileSync(join(ROOT, "db/exposed.json"), "utf8")) as { tables_select: string[]; functions: string[]; inner_select?: string[] };
    expect(exposed.tables_select.sort()).toEqual(TABLES.filter((t) => t.direct).map((t) => t.name).sort());
    // 서버가 "그 사람으로 내려가서" 읽는 표(안쪽 읽기)도 목록 셋이 같아야 해요: 정답지 ↔ db/exposed.json ↔ DB의 실제 권한(runChecks)
    expect([...(exposed.inner_select ?? [])].sort()).toEqual(TABLES.filter((t) => t.inner).map((t) => t.name).sort());
    expect((await runChecks(sql, exposed)).problems).toEqual([]);
  });

  it("L3: 서버 길 ↔ 정답지 — 만든 문마다 정답지 줄이 있고, 문의 길 말고 다른 서버 길이 없어요", () => {
    expect(lines("meta", "meta.doors").length).toBe(1);
    const sheetActions = new Set(SHEET.map((l) => l.action));
    const missing = Object.keys(DOORS).filter((name) => !sheetActions.has(name));
    expect(missing, "정답지에 줄이 없는 서버 문").toEqual([]);
    // "서버 그대로" 읽는 읽기 문은 이름과 까닭을 적어 둔 것뿐이에요(나머지 읽기 문은 그 사람으로 내려가서 읽어요 — D10 B1)
    const serverReads = Object.values(DOORS).filter((d) => d.mode === "read" && d.reads === "server").map((d) => d.name).sort();
    expect(serverReads, "tests/access/serverReads.ts에 먼저 적어요").toEqual(SERVER_READS.map((s) => s.door).sort());
    expect(SERVER_READS.every((s) => s.why.length > 10)).toBe(true);
    // 쓰기 문에 reads를 적는 것은 뜻이 없어요(쓰기 문은 늘 서버 그대로)
    expect(Object.values(DOORS).filter((d) => d.mode === "write" && d.reads !== undefined).map((d) => d.name)).toEqual([]);
    // 서버가 요청을 받는 길(app/api 아래 · 주소마다 먼저 도는 길)은 아래 목록이 전부예요. 더하려면 정답지 줄부터
    // app/app-icon = 홈 화면 앱 아이콘(빌드 때 한 번 그리는 엔진 그림 · 누구나 · 정답지 Z2)
    // app/api/my-banner = 내 배너 그림의 고정 길(남의 홈에 건 배너 코드의 그림 · 누구나 · 쿠키 없음 · 정답지 Z34 — B12)
    // app/api/cron/daily = 날마다 도는 길(Vercel 예약 실행 · 비밀 값이 맞을 때만 돌기 · 아니면 401 + 홈을 연 것과 같은 일만 · 정답지 S1 · S19 — B14)
    // app/api/cron/world = 제때 오는 알림(DB의 1분 예약이 부르는 길 · 비밀 값이 맞을 때만 · 아니면 401 · 답에 아무것도 안 실음 · 정답지 Y132 — W7-③)
    const ROUTES_ALLOWED = ["app/api/door/[name]/route.ts", "app/app-icon/[file]/route.tsx", "app/api/my-banner/route.ts", "app/api/app-icon/[file]/route.ts", "app/api/cron/daily/route.ts", "app/api/cron/world/route.ts"];
    const found = [...walk(join(ROOT, "app"))].map((p) => p.slice(ROOT.length + 1)).filter((p) => /(^|\/)route\.(ts|tsx|js)$/.test(p));
    expect(found.filter((f) => !ROUTES_ALLOWED.includes(f)), "정답지에 없는 서버 길").toEqual([]);
    expect(found).toContain("app/api/door/[name]/route.ts");
    // 바깥에서 부를 수 있는 DB 함수(X1-73)는 runChecks가 db/exposed.json과 견줘요(L2에서 같이 봄) — 지금은 0개
    const exposed = JSON.parse(readFileSync(join(ROOT, "db/exposed.json"), "utf8")) as { functions: string[] };
    expect(exposed.functions.filter((f) => !sheetActions.has(`rpc:${f}`))).toEqual([]);
  });
});
