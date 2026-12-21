import { afterAll, describe, expect, it } from "vitest";
import { buildSeed } from "@/lib/data/fake/seed";
import { TABLES } from "../access/tables";
import { PERSON_ID } from "../seed/people";
import { SEEDERS, seedDb } from "../seed/seedDb";
import { connect, rolledBack } from "./helpers";

/**
 * 시험 자료를 넣는 길(25 문서 6장 B1) — 가짜 자료의 처음 모습이 DB에 그대로 들어갔는지 · 표마다 넣는 길이 있는지.
 */
const sql = connect(1);
afterAll(() => sql.end());
const fake = buildSeed();

describe("시험 자료", () => {
  it("DB의 표마다 넣는 길이 하나씩 있어요(새 표를 만들고 빠뜨리면 여기서 떨어져요)", () => {
    expect(SEEDERS.map((s) => s.table).sort()).toEqual(TABLES.map((t) => t.name).sort());
  });

  it("가짜 자료의 사람이 번호 · 아이디 · 닉네임 · 역할 그대로 들어가 있어요", async () => {
    const rows = await sql`select id, login_id, nickname, role from app.members order by id`;
    const got = new Map(rows.map((r) => [r.id as string, r]));
    for (const m of fake.members) expect(got.get(m.id), m.id).toMatchObject({ login_id: m.login_id, nickname: m.nickname, role: m.role });
    expect(rows.length).toBe(fake.members.length + 1); // + 둘째 공동 작성자
  });

  it("정답지의 사람마다 시험 자료에 줄이 있어요(손님 · 나간 멤버는 줄이 없는 것이 맞아요)", async () => {
    const ids = new Set((await sql`select id from app.members`).map((r) => r.id as string));
    for (const [who, id] of Object.entries(PERSON_ID)) {
      if (who === "guest") expect(id).toBeNull();
      else if (who === "left") expect(ids.has(id!)).toBe(false);
      else expect(ids.has(id!), who).toBe(true);
    }
  });

  it("홈 설정 · 초대 코드가 가짜 자료와 같아요 · 주인은 한 명", async () => {
    const [h] = await sql`select name, join_mode, join_q, age_on, guest_calendar, guest_dday, main_theme from app.home_public`;
    expect(h).toMatchObject({ name: fake.home_public.name, join_mode: fake.home_public.join_mode, join_q: fake.home_public.join_q, age_on: fake.home_public.age_on, guest_calendar: false, guest_dday: false, main_theme: fake.home_public.main_theme });
    const [p] = await sql`select delegates, installed_at from app.home_private`;
    expect(p!.delegates).toEqual(fake.home_private.delegates);
    expect(p!.installed_at).not.toBeNull();
    expect((await sql`select code from app.invite_codes order by code`).map((r) => r.code)).toEqual(fake.invite_codes.map((c) => c.code).sort());
    expect(((await sql`select count(*)::int as n from app.members where role = 'owner'`)[0]!.n as number)).toBe(1);
  });

  it("한 번 더 넣어도 같은 모습이에요", async () => {
    const before = (await sql`select count(*)::int as n from app.members`)[0]!.n;
    await rolledBack(sql, async (tx) => {
      await seedDb(tx as never);
      expect((await tx`select count(*)::int as n from app.members`)[0]!.n).toBe(before);
      expect((await tx`select count(*)::int as n from app.audit_log`)[0]!.n).toBe(2);
    });
  });
});

describe("사람과 홈 표의 약속", () => {
  const tryIt = (q: (tx: import("postgres").TransactionSql) => Promise<unknown>) =>
    rolledBack(sql, async (tx) => {
      try {
        await q(tx);
        return "done";
      } catch (e) {
        return (e as { code?: string }).code ?? "?";
      }
    });
  const member = (tx: import("postgres").TransactionSql, id: string, login: string, nick: string, role: string) =>
    tx`insert into app.members (id, login_id, nickname, name_key, role) values (${id}, ${login}, ${nick}, ${nick}, ${role})`;

  it("주인은 한 줄만(둘째 주인 줄은 거절 — D7 R1의 바탕)", async () => {
    expect(await tryIt((tx) => member(tx, "t-x1", "second", "둘째", "owner"))).toBe("23505");
  });

  it("같은 아이디 · 같은 이름 열쇠는 한쪽만(D7 R4) — 거절된 줄은 붙잡지 않아요(X1-12)", async () => {
    expect(await tryIt((tx) => member(tx, "t-x2", "chestnut", "새이름", "pending"))).toBe("23505");
    expect(await tryIt((tx) => tx`insert into app.members (id, login_id, nickname, name_key, role) values ('t-x3', 'newlogin', '아무개', (select name_key from app.members where id = 'u-mem1'), 'pending')`)).toBe("23505");
    // 거절된 사람(조약돌 · pebble)과 같은 아이디 · 이름으로는 들어가요
    expect(await tryIt((tx) => tx`insert into app.members (id, login_id, nickname, name_key, role) select 't-x4', login_id, nickname, name_key, 'pending' from app.members where id = 'u-rejected'`)).toBe("done");
  });

  it("모르는 역할 값 · 대문자 아이디 · 빈 번호는 거절", async () => {
    expect(await tryIt((tx) => member(tx, "t-x5", "okname", "이름", "admin"))).toBe("23514");
    expect(await tryIt((tx) => member(tx, "t-x6", "UPPER", "이름2", "pending"))).toBe("23514");
    expect(await tryIt((tx) => member(tx, "", "okname2", "이름3", "pending"))).toBe("23514");
  });

  it("홈 설정은 한 줄뿐이에요(둘째 줄은 거절)", async () => {
    expect(await tryIt((tx) => tx`insert into app.home_public (one) values (true)`)).toBe("23505");
    expect(await tryIt((tx) => tx`insert into app.home_public (one) values (false)`)).toBe("23514");
    expect(await tryIt((tx) => tx`insert into app.home_private (one) values (false)`)).toBe("23514");
  });

  it("초대 코드의 남은 횟수는 0 아래로 못 내려가요(D7 R2의 바탕) · 사람이 나가면 그 사람의 다시 정하기 코드도 사라져요", async () => {
    expect(await tryIt((tx) => tx`update app.invite_codes set uses_left = -1`)).toBe("23514");
    const left = await rolledBack(sql, async (tx) => {
      await tx`delete from app.members where id = 'u-mem1'`;
      return (await tx`select count(*)::int as n from app.reset_codes where member_id = 'u-mem1'`)[0]!.n as number;
    });
    expect(left).toBe(0);
  });

  it("처음 값은 닫힌 쪽이에요(빈 DB: 가입 받지 않음 · 손님에게 안 보임 · 맡기기 없음 · 설치 전)", async () => {
    const { withScratchDb, MIGRATIONS } = await import("./helpers");
    const { applyMigrations } = await import("../../db/runner.mjs");
    await withScratchDb(async (fresh) => {
      await applyMigrations(fresh, { dir: MIGRATIONS, engine: "t" });
      const [h] = await fresh`select join_mode, age_on, guest_calendar, guest_dday from app.home_public`;
      expect(h).toMatchObject({ join_mode: "closed", age_on: false, guest_calendar: false, guest_dday: false });
      const [p] = await fresh`select delegates, installed_at, home_id from app.home_private`;
      expect(p!.delegates).toEqual({});
      expect(p!.installed_at).toBeNull();
      expect(String(p!.home_id).length).toBeGreaterThan(20);
      expect((await fresh`select app.home_ok() as ok`)[0]!.ok).toBe(false);
    });
  });
});
