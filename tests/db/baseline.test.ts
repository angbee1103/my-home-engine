import { createHash } from "node:crypto";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Sql } from "postgres";
import { describe, expect, it } from "vitest";
import { pickBackup, tableCols } from "@/lib/server/backup/read";
import { applyMigrations, listMigrations } from "../../db/runner.mjs";
import { canonical, takeSnapshot } from "../../db/snapshot.mjs";
import { SHEET } from "../access/sheet";
import { seedDb } from "../seed/seedDb";
import { MIGRATIONS, withScratchDb } from "./helpers";

/**
 * **V1 기준점 시험**(28 문서 5-2 · 정답지 Y20 · CLAUDE.md 9장 "마이그레이션 테스트") — 세계형 변경을 얹어도 홈의 자료가 그대로인가.
 *
 * 하는 일:
 *   ① 빈 DB에 **0001 ~ 0017만** 적용(= 진짜 홈이 열릴 때의 DB 모양 · 2026-12-15) → 홈의 시험 자료를 넣음
 *   ② 그때의 모습을 적어 둠: 자료 묶음의 지문 · 표마다 줄 수와 줄 지문 · 표의 칸 · 검사 · 색인 · 읽기 규칙 · 함수 · 안쪽 읽기 역할의 권한
 *   ③ **0018부터 끝까지** 적용(변경마다 걸린 시간을 잼)
 *   ④ 다시 적어서 견줌 — 홈 쪽은 **적어 둔 곳 말고는 하나도 달라지면 안 돼요**(아래 ALLOWED).
 *
 * 적용한 변경 파일은 지문으로 잠겨 있어서(db/runner.mjs) V1 때의 DB를 언제든 똑같이 다시 만들 수 있어요.
 * 그래서 "V1 DB 샘플 파일"을 저장소에 두지 않고 이 시험으로 대신해요(28 문서 10장 1번).
 *
 * 이 시험이 **못 보는 것** = 진짜 글의 옛 값(시험 자료에 없는 모양의 줄). 그건 진짜 홈에 얹기 전의 리허설이 봐요(28 문서 5-3).
 * 세계형 변경을 얹은 DB에서 홈의 정답지 전체 · 백업 → 되돌리기가 그대로 도는지는 `npm run test:db` 전체가 봐요(늘 변경 전부를 적용한 DB에서 돌아요).
 */

/** 진짜 홈이 열릴 때의 마지막 변경 번호(이 번호까지가 "V1의 DB") — 바꾸지 않아요 */
const BASE = 17;

/**
 * 세계형 변경이 **홈의 표**에서 바꿔도 되는 곳 — 여기에 없는 차이가 나오면 시험이 떨어져요.
 * 줄을 더할 때는 까닭을 D11-W○에 먼저 적어요("있는 칸 · 줄 · 읽기 규칙의 뜻을 바꾸지 않아요" — D11 4장).
 */
const ALLOWED = {
  /** 더한 칸(표.칸) — V1 줄에서는 늘 비어 있어야 해요 */
  addedColumns: ["files.world_id", "files.w_ref"],
  /** 넓힌 검사(표.검사 이름) — 옛 값은 전부 그대로 통과해야 해요(아래에서 따로 넣어 봐요) */
  widenedChecks: ["files.files_state_check", "files_gone.files_gone_state_check"], // files_gone = 0028(W4-①)의 고침 — 세계 파일 종류를 더 받아요
  /** 더한 검사 · 색인 */
  addedChecks: ["files.files_world_id_check", "files.files_w_ref_check", "files.files_world_side", "files.files_w_ref_side"],
  addedIndexes: ["files_world"],
  /**
   * 더한 읽기 규칙(0019 · 0022 · 0026의 아이템 그림 · 0051의 목록 그림 · 0055의 장소 그림 · D11 4장 2 · 4번) — 옛 규칙은 그대로이고, 모두 V1 줄에는 안 걸려요(세계형 게시판 줄 · w_* 파일 줄 ·
   * 세계 전용 멤버가 올린 자기 그림만 — 홈에는 그 역할이 올리는 길이 없어요).
   * V1 줄을 읽는 답이 그대로인지는 홈의 정답지 전체가 이 변경을 얹은 DB에서 봐요.
   */
  addedPolicies: ["boards.read_boards_world", "files.read_files_w_char", "files.read_files_w_item", "files.read_files_w_list", "files.read_files_w_msg", "files.read_files_w_place", "files.read_files_w_temp", "files.read_files_world"],
} as const;

type Shape = {
  snapshotSha: string;
  snapshotRows: Record<string, number>;
  tables: string[];
  rows: Record<string, { n: number; sha: string }>;
  columns: Record<string, string>;
  checks: Record<string, string>;
  indexes: Record<string, string>;
  policies: Record<string, string>;
  functions: Record<string, string>;
  grants: string[];
  raw: Record<string, unknown>;
};

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** 더한 칸을 뗀 줄(더한 칸이 V1 줄에서 비어 있는지는 따로 봐요) */
function stripAdded(table: string, row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) if (!(ALLOWED.addedColumns as readonly string[]).includes(`${table}.${k}`)) out[k] = v;
  return out;
}

async function capture(sql: Sql, onlyTables?: readonly string[]): Promise<Shape> {
  const all = (await sql`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p') order by 1`).map((r) => r.t as string);
  const tables = onlyTables ? all.filter((t) => onlyTables.includes(t)) : all;

  // 홈 백업의 자료 묶음(업데이트 직전 백업 · 주마다 백업이 쓰는 그 함수)
  const snap = await sql.begin("isolation level repeatable read read only", (tx) => takeSnapshot(tx));
  const data: Record<string, unknown> = {};
  const snapshotRows: Record<string, number> = {};
  for (const [k, v] of Object.entries(snap.data as Record<string, unknown>)) {
    data[k] = Array.isArray(v) ? v.map((r) => stripAdded(k, r as Record<string, unknown>)) : v;
    if (Array.isArray(v)) snapshotRows[k] = v.length;
  }

  // 표마다: 줄 수 + 줄 전체의 지문(사람 쪽 표 · 서버만 읽는 자리까지 — 백업에 안 들어가는 표도 그대로인지)
  const rows: Shape["rows"] = {};
  for (const t of tables) {
    const got = await sql`select to_jsonb(x) as row from ${sql(`app.${t}`)} x`;
    const lines = got.map((r) => JSON.stringify(stripAdded(t, r.row as Record<string, unknown>))).sort();
    rows[t] = { n: lines.length, sha: sha(lines.join("\n")) };
  }

  const columns: Shape["columns"] = {};
  for (const r of await sql`
    select table_name as t, column_name as c, data_type as ty, is_nullable as nn, coalesce(column_default, '') as d
    from information_schema.columns where table_schema = 'app' order by 1, 2`) {
    if (tables.includes(r.t as string)) columns[`${r.t}.${r.c}`] = `${r.ty}|${r.nn}|${r.d}`;
  }
  const checks: Shape["checks"] = {};
  for (const r of await sql`
    select cl.relname as t, con.conname as c, con.contype as k, pg_get_constraintdef(con.oid) as d
    from pg_constraint con join pg_class cl on cl.oid = con.conrelid join pg_namespace n on n.oid = cl.relnamespace
    where n.nspname = 'app' order by 1, 2`) {
    if (tables.includes(r.t as string)) checks[`${r.t}.${r.c}`] = `${r.k}|${r.d}`;
  }
  const indexes: Shape["indexes"] = {};
  for (const r of await sql`select tablename as t, indexname as i, indexdef as d from pg_indexes where schemaname = 'app' order by 1, 2`) {
    if (tables.includes(r.t as string)) indexes[r.i as string] = r.d as string;
  }
  const policies: Shape["policies"] = {};
  for (const r of await sql`select tablename as t, policyname as p, cmd, roles::text as roles, coalesce(qual, '') as q, coalesce(with_check, '') as w from pg_policies where schemaname = 'app' order by 1, 2`) {
    if (tables.includes(r.t as string)) policies[`${r.t}.${r.p}`] = `${r.cmd}|${r.roles}|${r.q}|${r.w}`;
  }
  const functions: Shape["functions"] = {};
  for (const r of await sql`
    select p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' as f, md5(pg_get_functiondef(p.oid)) as d
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and p.prokind = 'f' order by 1`) {
    functions[r.f as string] = r.d as string;
  }
  const grants = (await sql`
    select table_name || ':' || privilege_type || ':' || grantee as g from information_schema.role_table_grants
    where table_schema = 'app' and grantee not in ('postgres', 'supabase_admin') order by 1`)
    .map((r) => r.g as string)
    .filter((g) => tables.includes(g.split(":")[0]!));
  const rls = (await sql`select c.relname as t, c.relrowsecurity as on from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p') order by 1`)
    .filter((r) => tables.includes(r.t as string))
    .map((r) => `${r.t}:${r.on}`);

  return { snapshotSha: sha(canonical(data)), snapshotRows, tables, rows, columns, checks, indexes, policies, functions, grants: [...grants, ...rls], raw: snap.data as Record<string, unknown> };
}

/** 두 모습의 차이: 사라진 것 · 달라진 것 · 새로 생긴 것 */
function diff(before: Record<string, string>, after: Record<string, string>): { gone: string[]; changed: string[]; added: string[] } {
  const gone = Object.keys(before).filter((k) => !(k in after));
  const changed = Object.keys(before).filter((k) => k in after && before[k] !== after[k]);
  const added = Object.keys(after).filter((k) => !(k in before));
  return { gone, changed, added };
}

describe("V1 기준점 시험(Y20) — 세계형 변경을 얹어도 홈의 자료 · 표 모양 · 읽기 규칙이 그대로", () => {
  it("정답지에 Y20 줄이 있어요", () => {
    expect(SHEET.filter((l) => l.id === "Y20" && l.action === "meta.baseline").length).toBe(1);
  });

  it("0001 ~ 0017(진짜 홈이 열릴 때) + 시험 자료 → 0018부터 끝까지 → 홈 쪽은 적어 둔 곳 말고 달라진 것 0", async () => {
    const all = listMigrations(MIGRATIONS);
    expect(all.length, "세계형 변경은 0018부터").toBeGreaterThan(BASE);
    const done = await withScratchDb(async (sql) => {
      // ① V1의 DB
      const baseDir = mkdtempSync(join(tmpdir(), "v2base-"));
      for (const m of all.filter((x) => x.id <= BASE)) writeFileSync(join(baseDir, m.file), m.text);
      const first = await applyMigrations(sql, { dir: baseDir, engine: "v1" });
      expect(first.applied.length).toBe(BASE);
      await seedDb(sql, undefined, { only: (t) => !t.startsWith("app.w_") });

      // ② 그때의 모습
      const before = await capture(sql);
      expect(before.tables.filter((t) => t.startsWith("w_")), "V1의 DB에는 세계 표가 없어요").toEqual([]);
      expect(Object.values(before.snapshotRows).reduce((a, b) => a + b, 0), "시험 자료가 들어 있어요").toBeGreaterThan(100);
      expect(before.rows.files!.n, "파일 표에 V1 줄이 있어요").toBeGreaterThan(0);

      // ③ 세계형 변경(변경마다 걸린 시간 — 코어 표를 건드리는 변경이 오래 잠그지 않는지 · 28 문서 5-1)
      const times: string[] = [];
      let last = performance.now();
      const second = await applyMigrations(sql, {
        dir: MIGRATIONS,
        engine: "v2",
        log: (line: string) => {
          const now = performance.now();
          times.push(`${line.replace(" 적용했어요", "")} ${Math.round(now - last)}ms`);
          last = now;
        },
      });
      expect(second.applied).toEqual(all.filter((m) => m.id > BASE).map((m) => m.id));
      console.log(`[기준점] 세계형 변경 ${second.applied.length}개: ${times.join(" · ")} (시험 자료 · 이 컴퓨터의 값)`);

      // ④ 견주기 — 홈의 표만(V1 때 있던 표)
      const after = await capture(sql, before.tables);
      const afterAll = (await sql`select c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'app' and c.relkind in ('r', 'p')`).map((r) => r.t as string);

      // 표: 사라진 표 0 · 새 표는 모두 w_로 시작
      expect(before.tables.filter((t) => !afterAll.includes(t)), "사라진 표").toEqual([]);
      expect(afterAll.filter((t) => !before.tables.includes(t) && !t.startsWith("w_")), "세계형 변경이 만든 표는 w_로 시작해야 해요").toEqual([]);

      // 자료: 홈 백업의 자료 묶음 지문 · 표마다 줄 수와 줄 지문(더한 칸은 떼고)
      expect(after.snapshotRows).toEqual(before.snapshotRows);
      expect(after.snapshotSha, "홈 백업 자료 묶음의 지문").toBe(before.snapshotSha);
      // 변경 번호 표만은 달라져요(얹은 번호가 더해짐) — 옛 번호 17줄이 그대로인지는 따로 봐요
      const sansLog = (r: Shape["rows"]) => Object.fromEntries(Object.entries(r).filter(([t]) => t !== "schema_migrations"));
      expect(sansLog(after.rows), "표마다 줄 수 · 줄 지문(사람 쪽 표 · 서버만 읽는 자리 포함)").toEqual(sansLog(before.rows));
      expect(after.rows.schema_migrations!.n).toBe(all.length);
      const old = await sql`select id, name, checksum from app.schema_migrations where id <= ${BASE} order by id`;
      expect(old.map((r) => `${r.id}:${r.name}:${r.checksum}`)).toEqual(all.filter((m) => m.id <= BASE).map((m) => `${m.id}:${m.name}:${m.checksum}`));

      // 더한 칸은 V1 줄에서 전부 비어 있어요
      for (const col of ALLOWED.addedColumns) {
        const [t, c] = col.split(".") as [string, string];
        const [r] = await sql`select count(*)::int as n from ${sql(`app.${t}`)} where ${sql(c)} is not null`;
        expect(r!.n, `${col}이 채워진 V1 줄`).toBe(0);
      }

      // 칸: 사라지거나 달라진 칸 0 · 새 칸은 적어 둔 것만
      const cols = diff(before.columns, after.columns);
      expect([cols.gone, cols.changed], "사라지거나 모양이 달라진 칸").toEqual([[], []]);
      expect(cols.added.sort(), "홈의 표에 더한 칸").toEqual([...ALLOWED.addedColumns].sort());

      // 검사: 사라진 것 0 · 달라진 것은 "넓힌 검사"뿐 · 새 검사는 적어 둔 것만
      const chk = diff(before.checks, after.checks);
      expect(chk.gone, "사라진 검사 · 잠금 줄").toEqual([]);
      expect(chk.changed.sort(), "달라진 검사").toEqual([...ALLOWED.widenedChecks].sort());
      expect(chk.added.sort(), "홈의 표에 더한 검사").toEqual([...ALLOWED.addedChecks].sort());

      // 색인 · 읽기 규칙 · 함수 · 권한: 사라지거나 달라진 것 0
      const idx = diff(before.indexes, after.indexes);
      expect([idx.gone, idx.changed], "사라지거나 달라진 색인").toEqual([[], []]);
      expect(idx.added.sort()).toEqual([...ALLOWED.addedIndexes].sort());
      const pol = diff(before.policies, after.policies);
      expect([pol.gone, pol.changed, pol.added.sort()], "홈의 표의 읽기 규칙(사라짐 · 달라짐 · 더함)").toEqual([[], [], [...ALLOWED.addedPolicies].sort()]);
      const fn = diff(before.functions, after.functions);
      expect([fn.gone, fn.changed], "사라지거나 달라진 함수").toEqual([[], []]);
      expect(fn.added.filter((f) => !f.startsWith("w_")), "세계형 변경이 만든 함수는 w_로 시작해야 해요").toEqual([]);
      expect(after.grants, "안쪽 읽기 역할의 권한 · 잠금 규칙 켬").toEqual(before.grants);

      // 넓힌 검사: 옛 값 일곱 개가 전부 그대로 통과하고(옛 코드가 넣는 모양 — 세계 칸 없이), 모르는 값 · 섞인 줄은 여전히 거절
      const tryFile = async (id: string, state: string, extra: Record<string, unknown> = {}) => {
        try {
          await sql.begin(async (tx) => {
            const row = { id, owner_id: "u-mem1", state, post_id: state === "post" ? "p-일기-all" : null, type: "image/png", bytes: 1, ...extra };
            await tx`insert into app.files ${tx(row)}`;
            throw new Error("undo");
          });
        } catch (e) {
          return (e as { code?: string }).code ?? "ok";
        }
        return "ok";
      };
      for (const st of ["uploading", "temp", "draft", "post", "decor", "face", "dday"]) expect(await tryFile(`t-base-${st}`, st), `옛 값 ${st}`).toBe("ok");
      expect(await tryFile("t-base-x", "bogus"), "모르는 상태 값").toBe("23514");
      expect(await tryFile("t-base-y", "temp", { world_id: "w1" }), "V1 값의 줄에 세계 칸").toBe("23514");
      expect(await tryFile("t-base-z", "w_msg"), "세계 값의 줄인데 세계 칸이 빔").toBe("23514");
      expect(await tryFile("t-base-w", "w_msg", { world_id: "w1", w_ref: "m1" }), "세계 값의 줄").toBe("ok");
      // 빠진 파일의 자리(0028의 고침): 옛 값 다섯이 그대로 통과 · 세계 파일 종류도 받음 · 모르는 값은 거절
      const tryGone = async (id: string, state: string) => {
        try {
          await sql.begin(async (tx) => {
            await tx`insert into app.files_gone (id, state, type) values (${id}, ${state}, 'image/png')`;
            throw new Error("undo");
          });
        } catch (e) {
          return (e as { code?: string }).code ?? "ok";
        }
        return "ok";
      };
      for (const st of ["draft", "post", "decor", "face", "dday", "w_world", "w_design", "w_char", "w_msg", "w_mat"]) expect(await tryGone(`g-${st}`, st), `빠진 파일 ${st}`).toBe("ok");
      expect(await tryGone("g-x", "uploading"), "빠진 파일의 모르는 값").toBe("23514");

      // 옛 DB에서 만든 자료 묶음(= 업데이트 직전 백업)이 새 DB의 칸 목록에 그대로 읽혀요(건너뛰는 줄 0 · 줄 수 그대로)
      const picked = pickBackup(before.raw, await tableCols(sql), true);
      expect(picked, "옛 자료 묶음을 새 DB가 읽음").not.toBeNull();
      expect(picked!.skipped, "건너뛴 줄").toBe(0);
      const pickedRows = picked!.rows as Record<string, unknown[]>;
      for (const [t, n] of Object.entries(before.snapshotRows)) if (t in pickedRows) expect(pickedRows[t]!.length, `${t} 줄 수`).toBe(n);

      // 세계형 변경은 기록 없이 한 번 더 돌려도 같은 결과(여러 번 돌려도 같은 결과 — 실행기 시험과 같은 약속을 V1 자료가 든 DB에서)
      for (const m of all.filter((x) => x.id > BASE)) await sql.begin(async (tx) => void (await tx.unsafe(m.text)));
      const again = await capture(sql, before.tables);
      expect(sansLog(again.rows)).toEqual(sansLog(before.rows));
      expect(again.checks).toEqual(after.checks);
      return true;
    });
    if (done === null) return; // 새 DB를 못 만드는 곳(Supabase 묶음)은 건너뛰어요 — PostgreSQL 16 묶음 · 작업 공간에서 돌아요
  }, 120_000);
});
