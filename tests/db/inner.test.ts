import { afterAll, describe, expect, it } from "vitest";
import type { TransactionSql } from "postgres";
import { can } from "@/lib/auth/can";
import type { BoardTarget, PostTarget, Viewer } from "@/lib/auth/types";
import { BOARD_VIEW, DELEGATE_KEYS, VISIBILITY, type DelegateKey, type Role } from "@/lib/config/keys";
import type { Result } from "@/lib/data/types";
import { GUEST, defineDoor, fixedViewer, type DoorList } from "@/lib/server/door";
import { handleDoorRequest } from "@/lib/server/handle";
import { OUR_SCHEMAS } from "../../db/checks.mjs";
import { SHEET } from "../access/sheet";
import { TABLES } from "../access/tables";
import { PEOPLE, peopleOf, type Line, type Person } from "../access/types";
import { CANARY_B1, PERSON_ID } from "../seed/people";
import { delegatesOf } from "../seed/seedDb";
import { asReader, connect, rolledBack, type Probe } from "./helpers";

/**
 * 정답지 — "서버가 그 사람으로 내려가서 읽을 때"(via inner)와 B1에서 생긴 자리의 줄(D10 B1).
 *
 * 줄마다 해 보는 일(PROBES)을 줄 번호로 적어요. 정답지에 inner 줄이 있는데 여기에 없으면(또는 거꾸로) 시험이 떨어져요.
 * 서버 문(api)으로 도는 같은 줄은 그 문을 만드는 묶음에서 더해요.
 */
const sql = connect(3);
afterAll(() => sql.end());

type Rows = readonly Record<string, unknown>[];
type Ask = (tx: TransactionSql) => Promise<Rows>;
const APPROVED = ["owner", "co", "member", "world_only"];
const INNER_TABLES = TABLES.filter((t) => t.inner).map((t) => t.name);
const zero = (p: Probe) => p.kind === "denied" || p.rows.length === 0;
const text = (p: Probe) => (p.kind === "rows" ? JSON.stringify(p.rows) : "");

/** 그 사람으로 내려가 읽기 — delegates를 주면 그 스위치 묶음으로 바꿔 놓고(없던 일로 돌아가요) */
function read(who: Person, ask: Ask, opt: { delegates?: Line["delegates"]; before?: (tx: TransactionSql) => Promise<unknown> } = {}): Promise<Probe> {
  return asReader(sql, PERSON_ID[who], ask, async (tx) => {
    if (opt.delegates) await tx`update app.home_private set delegates = ${tx.json(delegatesOf(opt.delegates))}`;
    await opt.before?.(tx);
  });
}
const all = (table: string): Ask => (tx) => tx`select * from ${tx(table)}`;
const members = (roles?: string[]): Ask => (tx) => (roles ? tx`select * from app.members where role = any(${roles})` : tx`select * from app.members`);
const line = (id: string) => SHEET.find((l) => l.id === id)!;
const leaks = (id: string) => line(id).leak ?? [];

async function serverCount(q: (tx: TransactionSql) => Promise<Rows>): Promise<number> {
  return (await rolledBack(sql, q)).length;
}

/** 홈이 준비되지 않은 모습으로 바꿔 놓고(없던 일로 돌아가요) 모든 사람 × 안쪽 읽기 표가 0줄인지 */
async function nothingReadable(id: string, before: (tx: TransactionSql) => Promise<unknown>) {
  for (const who of peopleOf(line(id))) {
    for (const table of INNER_TABLES) {
      const got = await read(who, all(table), { before });
      expect(zero(got), `${id} ${who} → ${table}`).toBe(true);
    }
  }
}

const PROBES: Record<string, () => Promise<void>> = {
  "B1-a": async () => {
    expect(zero(await read("guest", members()))).toBe(true);
  },
  "B1-b": async () => {
    for (const who of peopleOf(line("B1-b"))) {
      const got = await read(who, members());
      expect(got.kind === "rows" && got.rows.map((r) => r.id), `B1-b ${who}`).toEqual([PERSON_ID[who]]);
      for (const c of leaks("B1-b")) expect(text(got), `B1-b ${who} 표식`).not.toContain(c);
    }
  },
  "B1-c": async () => {
    const got = await read("owner", members());
    expect(got.kind === "rows" && got.rows.length).toBe(await serverCount((tx) => tx`select id from app.members`));
    expect(text(got)).toContain(CANARY_B1.answer); // 주인은 가입 질문 답도 봐요
  },
  "B3-a": async () => {
    expect(zero(await read("co", members(["pending", "rejected"]), { delegates: "only:members" }))).toBe(true);
    const everything = await read("co", members(), { delegates: "only:members" });
    for (const c of leaks("B3-a")) expect(text(everything)).not.toContain(c);
  },
  "B3-b": async () => {
    const got = await read("co", members(), { delegates: "only:members" });
    expect(got.kind === "rows" && got.rows.length).toBe(await serverCount((tx) => tx`select id from app.members where role = any(${APPROVED})`));
    expect(got.kind === "rows" && got.rows.every((r) => APPROVED.includes(r.role as string))).toBe(true);
  },
  "B4-a": async () => {
    const got = await read("co", members(APPROVED), { delegates: "only:approve" });
    expect(got.kind === "rows" && got.rows.map((r) => r.id)).toEqual([PERSON_ID.co]);
  },
  "B4-b": async () => {
    expect(zero(await read("co", all("app.invite_codes"), { delegates: "only:approve" }))).toBe(true);
    expect(zero(await read("member1", all("app.invite_codes")))).toBe(true);
    expect(zero(await read("guest", all("app.invite_codes")))).toBe(true);
  },
  "B4-c": async () => {
    const pending = await read("co", members(["pending"]), { delegates: "only:approve" });
    expect(pending.kind === "rows" && pending.rows.length).toBe(await serverCount((tx) => tx`select id from app.members where role = 'pending'`));
    expect(text(pending)).toContain(CANARY_B1.answer);
    const codes = await serverCount((tx) => tx`select code from app.invite_codes`);
    expect(codes).toBeGreaterThan(0);
    const byJoin = await read("co", all("app.invite_codes"), { delegates: "only:join" });
    expect(byJoin.kind === "rows" && byJoin.rows.length).toBe(codes);
    const byOwner = await read("owner", all("app.invite_codes"), { delegates: "none" });
    expect(byOwner.kind === "rows" && byOwner.rows.length).toBe(codes);
  },
  "B8-a": async () => {
    for (const who of peopleOf(line("B8-a"))) {
      const got = await read(who, all("app.home_private"), { delegates: "all" });
      expect(zero(got), `B8-a ${who}`).toBe(true);
    }
    for (const who of ["guest", "pending", "world_only", "member2", "co2"] as const) expect(zero(await read(who, all("app.home_private"))), `B8-a ${who}`).toBe(true);
  },
  "B8-b": async () => {
    for (const who of peopleOf(line("B8-b"))) expect(zero(await read(who, all("app.audit_log"), { delegates: "all" })), `B8-b ${who}`).toBe(true);
    for (const who of ["guest", "pending", "world_only", "member2", "co2"] as const) expect(zero(await read(who, all("app.audit_log"))), `B8-b ${who}`).toBe(true);
  },
  "B8-c": async () => {
    const home = await read("owner", all("app.home_private"));
    expect(home.kind === "rows" && home.rows.length).toBe(1);
    expect(text(home)).toContain(CANARY_B1.home_id);
    const log = await read("owner", all("app.audit_log"));
    expect(log.kind === "rows" && log.rows.length).toBeGreaterThanOrEqual(2);
    expect(text(log)).toContain(CANARY_B1.audit);
  },
  "S3-a": () =>
    nothingReadable("S3-a", async (tx) => {
      await tx`update app.members set role = 'member' where role = 'owner'`;
      await tx`update app.home_private set installed_at = null`;
    }),
  "S15-a": () =>
    nothingReadable("S15-a", async (tx) => {
      await tx`update app.members set role = 'member' where role = 'owner'`;
      await tx`update app.home_private set installed_at = now()`;
    }),
  Z4: async () => {
    for (const who of peopleOf(line("Z4"))) {
      for (const t of TABLES.map((x) => x.name)) {
        // 고치기는 "아무 칸이나 제 값으로" — 저절로 매겨지는 번호 칸은 권한을 보기 전에 다른 까닭으로 막혀서 빼고 골라요
        const col = (await sql`
          select column_name from information_schema.columns
          where table_schema || '.' || table_name = ${t} and is_identity = 'NO' and is_generated = 'NEVER'
          order by ordinal_position limit 1`)[0]!.column_name as string;
        const asks: Ask[] = [
          (tx) => tx`insert into ${tx(t)} default values`,
          (tx) => tx`update ${tx(t)} set ${tx(col)} = ${tx(col)}`,
          (tx) => tx`delete from ${tx(t)}`,
          (tx) => tx`truncate ${tx(t)}`,
        ];
        for (const [i, ask] of asks.entries()) {
          const got = await read(who, ask).catch((e: { code?: string }) => ({ kind: "other" as const, code: e.code ?? "?" }));
          expect(got.kind, `Z4 ${who} → ${t} #${i}: 거절이 아니에요`).toBe("denied");
        }
      }
    }
  },
  Z7: async () => {
    for (const id of [PERSON_ID.left, "no-such-member", ""]) {
      const m = await asReader(sql, id, members());
      expect(zero(m), `Z7 ${id} 멤버 표`).toBe(true);
      expect(zero(await asReader(sql, id, all("app.home_private")))).toBe(true);
      expect(zero(await asReader(sql, id, all("app.audit_log")))).toBe(true);
      // 손님만큼은 봐요(홈 공개 설정 한 줄)
      const home = await asReader(sql, id, all("app.home_public"));
      expect(home.kind === "rows" && home.rows.length).toBe(1);
      const role = await asReader(sql, id, (tx) => tx`select app.my_role() as role`);
      expect(role.kind === "rows" && role.rows[0]!.role).toBe("guest");
    }
  },
  Z9: async () => {
    const delegate = Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean>;
    const people: { who: Person; role: Role }[] = [
      { who: "guest", role: "guest" },
      { who: "pending", role: "pending" },
      { who: "rejected", role: "pending" }, // 거절된 신청은 승인 대기와 같은 답(D7 9장 5번)
      { who: "world_only", role: "world_only" },
      { who: "member1", role: "member" },
      { who: "co", role: "co" },
      { who: "owner", role: "owner" },
    ];
    const board = (view: BoardTarget["view"]): BoardTarget => ({ id: "b", kind: "posting", view, write: "member", comments: "on", show_pw: "lock", show_member: "lock", deleted: false });
    for (const p of people) {
      const viewer: Viewer = { id: PERSON_ID[p.who], role: p.role, delegate, keepLogin: false };
      const role = await read(p.who, (tx) => tx`select app.my_role() as role`);
      expect(role.kind === "rows" && role.rows[0]!.role, `Z9 ${p.who} 역할`).toBe(p.role);
      for (const view of BOARD_VIEW) {
        const got = await read(p.who, (tx) => tx`select app.board_view_ok(${view}) as ok`);
        expect(got.kind === "rows" && got.rows[0]!.ok, `Z9 ${p.who} 게시판 ${view}`).toBe(can(viewer, "board.view", board(view)).result === "ok");
      }
      for (const vis of VISIBILITY) {
        for (const author of [viewer.id, "someone-else", null]) {
          const post: PostTarget = { id: "p", board: board("all"), author_id: author, author_is_owner: false, vis, deleted: false, unlocked: false };
          const got = await read(p.who, (tx) => tx`select app.post_vis_ok(${vis}, ${author}) as ok`);
          expect(got.kind === "rows" && got.rows[0]!.ok, `Z9 ${p.who} 글 ${vis} · 쓴 사람 ${author === viewer.id ? "나" : author}`).toBe(can(viewer, "post.view", post).result === "ok");
        }
      }
    }
    // 모르는 값은 못 봄(닫힌 쪽)
    const odd = await read("owner", (tx) => tx`select app.board_view_ok('everyone') as ok`);
    expect(odd.kind === "rows" && odd.rows[0]!.ok).toBe(false);
  },
  Z10: async () => {
    const ACTION: Partial<Record<DelegateKey, Parameters<typeof can>[1]>> = {
      info: "home.info",
      theme: "theme.manage",
      boards: "board.manage",
      approve: "join.approve",
      members: "member.list",
      join: "join.config",
      trash: "trash.all",
      backup: "backup.create",
    };
    const held = async (who: Person, spec: Line["delegates"]) => {
      const got = await read(who, (tx) => tx`select k, app.has_delegate(k) as ok from unnest(${[...DELEGATE_KEYS]}::text[]) k`, { delegates: spec });
      if (got.kind !== "rows") throw new Error("has_delegate를 부를 수 없어요");
      return Object.fromEntries(got.rows.map((r) => [r.k as string, r.ok as boolean]));
    };
    for (const k of DELEGATE_KEYS) {
      const spec = `only:${k}` as const;
      const co = await held("co", spec);
      for (const j of DELEGATE_KEYS) expect(co[j], `Z10 공동 작성자 · ${k}만 켬 → ${j}`).toBe(j === k);
      // 화면의 can()과 같은 답(스위치 하나로 되는 일)
      const viewer: Viewer = { id: PERSON_ID.co, role: "co", delegate: delegatesOf(spec) as Record<DelegateKey, boolean>, keepLogin: false };
      const ask = can as (v: Viewer, action: string, target?: unknown) => ReturnType<typeof can>;
      for (const [j, action] of Object.entries(ACTION)) {
        const answer = action === "join.approve" ? ask(viewer, action, {}) : ask(viewer, action);
        expect(answer.result === "ok", `Z10 can ${action} · ${k}만 켬`).toBe(co[j]);
      }
      const owner = await held("owner", spec);
      expect(Object.values(owner).every((v) => v === true), `Z10 주인 · ${k}만 켬`).toBe(true);
    }
    for (const who of ["member1", "guest", "pending", "world_only"] as const) {
      const got = await held(who, "all");
      expect(Object.values(got).every((v) => v === false), `Z10 ${who}`).toBe(true);
    }
    // 모르는 스위치 이름 · 빈 묶음 = 아님
    const odd = await read("co", (tx) => tx`select app.has_delegate('no_such_switch') as a, app.has_delegate('') as b`, { delegates: "all" });
    expect(odd.kind === "rows" && [odd.rows[0]!.a, odd.rows[0]!.b]).toEqual([false, false]);
    const none = await held("co", "none");
    expect(Object.values(none).every((v) => v === false)).toBe(true);
  },
};

/** 아무도 못 읽는 자리 — 안쪽 읽기 역할로 내려가도(주인으로도) 0줄 */
for (const id of ["B9-a", "B9-b", "B9-c", "B9-d", "Z5"]) {
  PROBES[id] = async () => {
    const l = line(id);
    const table = l.target.replace(/^table:/, "");
    for (const who of peopleOf(l)) {
      const got = await read(who, all(table));
      expect(zero(got), `${id} ${who} → ${table}`).toBe(true);
      for (const c of l.leak ?? []) expect(text(got)).not.toContain(c);
    }
  };
}

/* ── B4: 게시판과 글의 읽기 규칙(D3 8-2) ── */

const codeCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const codeOrder = (a: string[]) => [...a].sort(codeCmp);
const ids = (p: Probe) => (p.kind === "rows" ? p.rows.map((r) => r.id as string) : []);
const MEMBER_BOARDS = ["b-album", "b-studio", "b-wish"];

PROBES["C1-b"] = async () => {
  for (const who of peopleOf(line("C1-b"))) {
    const b = await read(who, (tx) => tx`select id from app.boards where id = any(${MEMBER_BOARDS})`);
    expect(ids(b), `C1-b ${who} 게시판`).toEqual([]);
    const p = await read(who, (tx) => tx`select id, title from app.posts where board_id = any(${MEMBER_BOARDS})`);
    expect(ids(p), `C1-b ${who} 글`).toEqual([]);
    // 누구나 게시판의 전체 공개 글은 읽혀요(되는 것도)
    expect(ids(await read(who, (tx) => tx`select id from app.posts where id = 'p-일기-all'`))).toEqual(["p-일기-all"]);
  }
  // 멤버는 '멤버부터' 게시판을 읽어요 · '공동 작성자부터'는 못 읽어요
  expect(ids(await read("member1", (tx) => tx`select id from app.boards where id = any(${MEMBER_BOARDS}) order by id`))).toEqual(["b-album", "b-wish"]);
};

PROBES["C5-b"] = async () => {
  for (const who of peopleOf(line("C5-b"))) {
    const p = await read(who, (tx) => tx`select id from app.posts where vis = 'password' and author_id is distinct from ${PERSON_ID[who]}`);
    expect(ids(p), `C5-b ${who} 글`).toEqual([]);
    const c = await read(who, (tx) => tx`select c.id from app.comments c where c.post_id = 'p-일기-pw'`);
    expect(ids(c), `C5-b ${who} 댓글`).toEqual([]);
  }
  // 쓴 사람 · 주인은 읽어요 · 통과표가 있으면(그 브라우저) 읽어요 — 통과표는 서버 문 시험(C6)에서
  const state = JSON.stringify([await sql`select id, board_id, vis, author_id, deleted_at from app.posts where id = 'p-일기-pw'`, await sql`select id, view, deleted_at, t, kind from app.boards where id='b-diary'`, await sql`select id, role from app.members where id='u-mem1'`]);
  expect(ids(await read("member1", (tx) => tx`select id from app.posts where id = 'p-일기-pw'`)), state).toEqual(["p-일기-pw"]);
  expect(ids(await read("owner", (tx) => tx`select id from app.comments where post_id = 'p-일기-pw'`))).toEqual(["c-6"]);
};

PROBES["C7-b"] = async () => {
  for (const who of peopleOf(line("C7-b"))) {
    const p = await read(who, (tx) => tx`select id from app.posts where vis = 'private' and author_id is distinct from ${PERSON_ID[who]}`);
    expect(ids(p), `C7-b ${who} 글`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select id from app.comments where post_id = 'p-일기-private'`)), `C7-b ${who} 댓글`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select a as id from app.post_links l join app.posts p on p.id = l.b where p.vis = 'private'`)), `C7-b ${who} 연결`).toEqual([]);
  }
  // 주인은 남의 비공개 글 · 나간 멤버의 비공개 글을 읽어요(C10의 표 쪽)
  expect(ids(await read("owner", (tx) => tx`select id from app.posts where id = any(${["p-일기-private", "p-일기-left-private"]}) order by id`))).toEqual(["p-일기-left-private", "p-일기-private"]);
};

/* ── B5: 파일 표의 읽기 규칙(0005 read_files) ── */

PROBES["G1-b"] = async () => {
  const { buildSeed } = await import("@/lib/data/fake/seed");
  const { readableFile } = await import("@/lib/data/fake/files");
  const { viewerFor } = await import("@/lib/data/fake/targets");
  const d = buildSeed();
  const seeded = new Set(d.files.map((f) => f.id));
  // 표 규칙 = 가짜 문(화면과 같은 can())의 "읽을 수 있는 파일" — 사람마다 · 시험 자료의 파일 전부
  for (const who of ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "owner"] as const) {
    const id = PERSON_ID[who];
    const byRule = codeOrder(ids(await read(who, (tx) => tx`select id from app.files`)).filter((x) => seeded.has(x)));
    const v = viewerFor(d, id);
    const byFake = codeOrder(d.files.filter((f) => readableFile(d, v, { file: f.id }) !== null).map((f) => f.id));
    expect(byRule, `G1-b ${who}`).toEqual(byFake);
  }
  // 못 읽는 글의 사진 · 남이 올리고 안 붙인 사진 · 올리는 중인 줄 — 0줄(주인도 남의 안 붙은 사진은 못 봐요 · X1-15)
  const before = async (tx: TransactionSql) => {
    await tx`insert into app.files (id, owner_id, state, type, bytes, name) values ('f-t-loose', 'u-mem1', 'temp', 'image/png', 10, 'a.png'), ('f-t-up', 'u-mem1', 'uploading', 'image/png', 10, 'b.png')`;
  };
  for (const who of peopleOf(line("G1-b"))) {
    expect(ids(await read(who, (tx) => tx`select id from app.files where id in ('f-t-loose', 'f-t-up')`, { before })), `G1-b ${who}`).toEqual([]);
  }
  expect(ids(await read("owner", (tx) => tx`select id from app.files where id in ('f-t-loose', 'f-t-up')`, { before }))).toEqual([]);
  expect(ids(await read("member1", (tx) => tx`select id from app.files where id in ('f-t-loose', 'f-t-up') order by id`, { before }))).toEqual(["f-t-loose"]);
};

PROBES["C13-b"] = async () => {
  for (const who of peopleOf(line("C13-b"))) {
    expect(ids(await read(who, (tx) => tx`select id from app.boards where deleted_at is not null`)), `C13-b ${who} 게시판`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select id from app.posts where board_id = 'b-old' or deleted_at is not null`)), `C13-b ${who} 글`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select id from app.comments where deleted_at is not null`)), `C13-b ${who} 댓글`).toEqual([]);
  }
  // 서버 그대로는 있어요(휴지통 문이 읽는 길 — B6)
  expect(await serverCount((tx) => tx`select id from app.posts where board_id = 'b-old'`)).toBeGreaterThan(0);
};

/* ── B6: 쓰던 글 · 댓글의 읽기 규칙(0006 read_drafts · 0004 read_comments) ── */

PROBES["E8-b"] = async () => {
  // 시험 자료: 멤버 1의 쓰던 글(새 글) · 고치던 내용(자기 글) — 표식 낱말이 든 줄(tests/seed/seedDb.ts extras)
  expect(await serverCount((tx) => tx`select id from app.drafts where owner_id = 'u-mem1'`)).toBe(2);
  for (const who of peopleOf(line("E8-b"))) {
    const got = await read(who, (tx) => tx`select id, data from app.drafts where owner_id = 'u-mem1'`);
    expect(ids(got), `E8-b ${who}`).toEqual([]);
    for (const c of leaks("E8-b").concat(["CANARY-907"])) expect(text(await read(who, all("app.drafts"))), `E8-b ${who} 표식`).not.toContain(c);
  }
  // 본인은 자기 줄만(되는 것도)
  expect(codeOrder(ids(await read("member1", all("app.drafts"))))).toEqual(["t-draft-edit", "t-draft-new"]);
  // 나간 사람 · 모르는 번호로 내려가도 0
  expect(ids(await read("left", all("app.drafts")))).toEqual([]);
};

PROBES["G8"] = async () => {
  // 못 읽는 글의 댓글 · 휴지통에 간 글의 댓글 · 지운 댓글 — 0줄
  const hidden = ["p-일기-member", "p-일기-pw", "p-일기-private"];
  for (const who of peopleOf(line("G8"))) {
    const id = PERSON_ID[who];
    const rows = await read(who, (tx) => tx`
      select c.id from app.comments c join app.posts p on p.id = c.post_id
      where (p.id = any(${hidden}) and p.author_id is distinct from ${id} and not (p.vis = 'member' and ${["member2", "co", "co2"].includes(who)}))
         or c.deleted_at is not null`);
    expect(ids(rows), `G8 ${who}`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select id from app.comments where post_id in (select id from app.posts where deleted_at is not null)`)), `G8 ${who} 휴지통 글`).toEqual([]);
  }
  // 서버 그대로는 있어요(휴지통 · 쓰는 문이 읽는 길)
  expect(await serverCount((tx) => tx`select id from app.comments where post_id = any(${hidden})`)).toBeGreaterThan(0);
  // 읽을 수 있는 글의 댓글은 읽혀요(되는 것도)
  expect(ids(await read("guest", (tx) => tx`select id from app.comments where post_id = 'p-일기-all' and deleted_at is null`)).length).toBeGreaterThan(0);
};

/* ── B7: 메모 낱장 · 본 곳의 읽기 규칙(0004 read_memo_entries · 0007 read_memo_seen) ── */

const GUESTY_PEOPLE = ["guest", "pending", "rejected", "world_only"] as const;

PROBES["G8-b"] = async () => {
  // 못 읽는 타래: 멤버 공개(멤버 2의 겨울 준비) · 안 푼 비밀번호 · 남의 비공개 · 공동 작성자부터 게시판(작업실) — 사람마다 다른 몫
  const studio = (await rolledBack(sql, (tx) => tx`select id from app.posts where board_id = 'b-studio' and kind = 'memo'`)).map((r) => r.id as string);
  expect(studio.length).toBeGreaterThan(0);
  const hiddenFor = (who: Person): string[] => {
    const always = ["p-memo-pw", "p-memo-private"];
    if (who === "co" || who === "co2") return always;
    if (who === "member2") return [...always, ...studio];
    return [...always, "p-memo-winter", ...studio];
  };
  const del = async (tx: TransactionSql) => tx`
    insert into app.memo_entries (id, post_id, author_id, body, deleted_at, deleted_by) values ('t-memo-del', 'p-memo-walk', 'u-mem1', '{}'::jsonb, now(), 'u-mem1')`;
  for (const who of peopleOf(line("G8-b"))) {
    const hidden = hiddenFor(who);
    const got = await read(who, (tx) => tx`select id, body from app.memo_entries where post_id = any(${hidden})`);
    expect(ids(got), `G8-b ${who}`).toEqual([]);
    // 손님 쪽에게는 표식 낱말이 든 타래(멤버 공개 · 비밀번호 · 비공개)가 하나도 안 보여요
    if ((GUESTY_PEOPLE as readonly string[]).includes(who)) expect(text(await read(who, all("app.memo_entries"))), `G8-b ${who} 표식`).not.toContain("CANARY-");
    // 지운 낱장 · 휴지통에 간 타래의 낱장 0줄
    expect(ids(await read(who, (tx) => tx`select id from app.memo_entries where id = 't-memo-del'`, { before: del })), `G8-b ${who} 지운 낱장`).toEqual([]);
    expect(ids(await read(who, (tx) => tx`select id from app.memo_entries where post_id = 'p-memo-walk'`, { before: (tx) => tx`update app.posts set deleted_at = now() where id = 'p-memo-walk'` })), `G8-b ${who} 휴지통 타래`).toEqual([]);
  }
  // 서버 그대로는 있어요(쓰는 문 · 휴지통이 읽는 길)
  expect(await serverCount((tx) => tx`select id from app.memo_entries where post_id = any(${["p-memo-pw", "p-memo-private"]})`)).toBeGreaterThan(0);
  // 읽을 수 있는 타래의 낱장은 읽혀요(되는 것도) · 주인은 남의 비공개 타래도
  expect(ids(await read("guest", (tx) => tx`select id from app.memo_entries where post_id = 'p-memo-walk'`)).length).toBeGreaterThan(0);
  expect(ids(await read("owner", (tx) => tx`select id from app.memo_entries where post_id = 'p-memo-private'`)).length).toBeGreaterThan(0);
};

PROBES["Z22"] = async () => {
  // 시험 자료: 멤버 1이 산책 타래를 둘째 낱장까지 본 줄(가짜 자료의 처음 모습 — lib/data/fake/seed.ts seedMemoSeen)
  expect(await serverCount((tx) => tx`select member_id from app.memo_seen where member_id = 'u-mem1'`)).toBe(1);
  for (const who of peopleOf(line("Z22"))) {
    expect(zero(await read(who, (tx) => tx`select member_id, post_id from app.memo_seen where member_id = 'u-mem1'`)), `Z22 ${who}`).toBe(true);
  }
  // 본인은 자기 줄만 · 나간 사람 · 손님은 0
  const mine = await read("member1", all("app.memo_seen"));
  expect(mine.kind === "rows" ? mine.rows.map((r) => [r.member_id, r.post_id]) : null).toEqual([["u-mem1", "p-memo-walk"]]);
  expect(zero(await read("left", all("app.memo_seen")))).toBe(true);
  // 승인 대기로 내려간 사람(본인 줄이 있어도)은 0 — 본 곳은 승인된 사람에게만
  expect(zero(await read("member1", all("app.memo_seen"), { before: (tx) => tx`update app.members set role = 'pending' where id = 'u-mem1'` }))).toBe(true);
};

/* ── B8: 연결 줄(다른 버전 · 로그 · 연관 포스트)의 읽기 규칙(0004 read_post_links — 양쪽을 다 읽을 수 있을 때만) ── */

PROBES["G7-b"] = async () => {
  // 시험 자료의 연결: 누구나 보는 카드 ↔ 다른 버전(밤송이 AU · 멤버 공개 카드) · 로그 셋 · 일기의 연관 포스트(멤버 공개 글 하나 낌).
  // 남의 비공개 카드와 이은 줄을 하나 더 넣고 봐요(없던 일로 돌아가요)
  const more = (tx: TransactionSql) => tx`insert into app.post_links (a, b, kind, ord) values ('p-카드-all', 'p-카드-private', 'version', 9) on conflict do nothing`;
  expect(await serverCount((tx) => tx`select a from app.post_links where b in ('p-카드-member', 'p-일기-member')`)).toBeGreaterThanOrEqual(3);
  for (const who of peopleOf(line("G7-b"))) {
    const hidden = (GUESTY_PEOPLE as readonly string[]).includes(who) ? ["p-카드-member", "p-일기-member", "p-카드-private"] : ["p-카드-private"];
    const got = await read(who, (tx) => tx`select a, b, kind from app.post_links where a = any(${hidden}) or b = any(${hidden})`, { before: more });
    expect(zero(got), `G7-b ${who}`).toBe(true);
    // 한쪽이 휴지통에 간 줄도 0(다른 버전 카드를 지움)
    const trashed = await read(who, (tx) => tx`select a from app.post_links where kind = 'version' and b = 'p-card-au'`, { before: (tx) => tx`update app.posts set deleted_at = now() where id = 'p-card-au'` });
    expect(zero(trashed), `G7-b ${who} 휴지통`).toBe(true);
    // 양쪽을 다 읽는 줄은 읽혀요(되는 것도 — 누구나 보는 카드의 누구나 보는 로그)
    const open = await read(who, (tx) => tx`select a from app.post_links where a = 'p-카드-all' and b = 'p-일기-all' and kind = 'card_log'`);
    expect(open.kind === "rows" && open.rows.length, `G7-b ${who} 읽히는 줄`).toBe(1);
  }
  // 쓴 사람은 자기 비공개 카드와 이은 줄을 읽어요
  const own = await read("member1", (tx) => tx`select a from app.post_links where b = 'p-카드-private'`, { before: more });
  expect(own.kind === "rows" && own.rows.length).toBe(1);
};

/* ── B9: TRPG 로그 ── */

PROBES["G8-log"] = async () => {
  // 못 읽는 세션: 멤버 공개(손님 쪽) · 멤버 1의 비공개(멤버 2 · 공동 작성자) — 시험 자료의 묶음 · 머리(표식 낱말 CANARY-log가 든 화자 이름)
  const hiddenFor = (who: Person): string[] => (who === "member2" || who === "co" ? ["p-세션-private"] : ["p-세션-member", "p-세션-private"]);
  expect(await serverCount((tx) => tx`select post_id from app.log_chunks where post_id = any(${["p-세션-member", "p-세션-private"]})`)).toBeGreaterThan(0);
  for (const who of peopleOf(line("G8-log"))) {
    const hidden = hiddenFor(who);
    for (const t of ["app.log_chunks", "app.log_heads"]) {
      expect(zero(await read(who, (tx) => tx`select post_id from ${tx(t)} where post_id = any(${hidden})`)), `G8-log ${who} ${t}`).toBe(true);
      // 표식: 손님 쪽은 CANARY-log가 하나도 · 멤버 2 · 공동 작성자는 비공개 세션의 것(CANARY-log-sp2)이 없어야 해요
      const words = who === "member2" || who === "co" ? ["CANARY-log-sp2"] : leaks("G8-log");
      for (const w of words) expect(text(await read(who, all(t))), `G8-log ${who} ${t} 표식`).not.toContain(w);
    }
    // 세션의 화자도 같은 규칙(못 읽는 세션의 화자 0줄)
    expect(zero(await read(who, (tx) => tx`select id from app.log_speakers where post_id = any(${hidden})`)), `G8-log ${who} 화자`).toBe(true);
    // 휴지통에 간 세션 · 안 푼 비밀번호 세션의 묶음도 0줄(읽을 수 있던 세션을 바꿔 놓고 — 없던 일로 돌아가요)
    expect(zero(await read(who, (tx) => tx`select post_id from app.log_chunks where post_id = 'p-세션-all'`, { before: (tx) => tx`update app.posts set deleted_at = now() where id = 'p-세션-all'` })), `G8-log ${who} 휴지통`).toBe(true);
    expect(zero(await read(who, (tx) => tx`select post_id from app.log_chunks where post_id = 'p-세션-all'`, { before: async (tx) => { await tx`update app.posts set vis = 'password' where id = 'p-세션-all'`; await tx`insert into app.post_secrets (post_id, pw_hash, rev) values ('p-세션-all', repeat('x', 40), 1) on conflict do nothing`; } })), `G8-log ${who} 비밀번호`).toBe(true);
  }
  // 읽을 수 있는 세션은 읽혀요(되는 것도) · 주인은 남의 비공개 세션도
  expect(ids(await read("guest", (tx) => tx`select post_id as id from app.log_chunks where post_id = 'p-세션-all'`)).length).toBeGreaterThan(0);
  expect(ids(await read("member2", (tx) => tx`select post_id as id from app.log_heads where post_id = 'p-세션-member'`))).toEqual(["p-세션-member"]);
  expect(ids(await read("owner", (tx) => tx`select post_id as id from app.log_chunks where post_id = 'p-세션-private'`)).length).toBeGreaterThan(0);
};

PROBES["G9"] = async () => {
  // 기억해 둔 화자(post_id 없음) — 시험 자료에 둘(KP · 하람). 세션 게시판에 쓸 수 있는 사람 = 멤버부터
  expect(await serverCount((tx) => tx`select id from app.log_speakers where post_id is null`)).toBeGreaterThan(0);
  for (const who of peopleOf(line("G9"))) {
    expect(zero(await read(who, (tx) => tx`select id, name from app.log_speakers where post_id is null`)), `G9 ${who}`).toBe(true);
  }
  // 쓸 수 있는 사람은 읽어요 · 게시판의 "쓸 수 있는 사람"을 주인으로 좁히면 멤버도 0줄
  expect(ids(await read("member1", (tx) => tx`select id from app.log_speakers where post_id is null`)).length).toBeGreaterThan(0);
  expect(zero(await read("member1", (tx) => tx`select id from app.log_speakers where post_id is null`, { before: (tx) => tx`update app.boards set write = 'owner' where id = 'b-session'` }))).toBe(true);
};

PROBES["G11-book"] = async () => {
  expect(await serverCount((tx) => tx`select id from app.book_presets where owner_id = 'u-mem1'`)).toBe(1);
  for (const who of peopleOf(line("G11-book"))) {
    expect(zero(await read(who, (tx) => tx`select id, name from app.book_presets where owner_id = 'u-mem1'`)), `G11-book ${who}`).toBe(true);
    for (const w of leaks("G11-book")) expect(text(await read(who, all("app.book_presets"))), `G11-book ${who} 표식`).not.toContain(w);
  }
  expect(ids(await read("member1", all("app.book_presets")))).toEqual(["t-book-mem1"]);
};

PROBES["G20"] = async () => {
  expect(await serverCount((tx) => tx`select owner_id from app.log_styles where owner_id = 'u-mem1'`)).toBe(1);
  for (const who of peopleOf(line("G20"))) {
    expect(zero(await read(who, (tx) => tx`select owner_id from app.log_styles where owner_id = 'u-mem1'`)), `G20 ${who}`).toBe(true);
    for (const w of leaks("G20")) expect(text(await read(who, all("app.log_styles"))), `G20 ${who} 표식`).not.toContain(w);
  }
  const mine = await read("member1", all("app.log_styles"));
  expect(mine.kind === "rows" ? mine.rows.map((r) => r.owner_id) : null).toEqual(["u-mem1"]);
};

PROBES["G10"] = async () => {
  // 서버 그대로는 넣어 둔 위젯 · 지난 배치 · 컬러 세트가 있어요(시험 자료의 표식 줄)
  expect(await serverCount((tx) => tx`select id from app.widgets where out = false`)).toBeGreaterThan(0);
  expect(await serverCount((tx) => tx`select id from app.layout_history`)).toBeGreaterThan(0);
  const l = line("G10");
  for (const who of peopleOf(l)) {
    for (const t of ["app.widgets", "app.layout_history", "app.color_sets"]) {
      const got = await read(who, all(t), { delegates: l.delegates });
      expect(zero(got), `G10 ${who} → ${t}`).toBe(true);
      for (const w of leaks("G10")) expect(text(got), `G10 ${who} → ${t} 표식`).not.toContain(w);
    }
  }
  // 주인 · "테마 · 꾸미기"를 맡은 공동 작성자는 읽어요(넣어 둔 것까지 · 지운 위젯은 0)
  for (const who of ["owner", "co"] as const) {
    const ws = await read(who, all("app.widgets"), { delegates: "all" });
    expect(text(ws), `${who} 넣어 둔 위젯`).toContain(CANARY_B1.widget);
    expect(zero(await read(who, all("app.layout_history"), { delegates: "all" }))).toBe(false);
    expect(zero(await read(who, all("app.color_sets"), { delegates: "all" }))).toBe(false);
  }
  const trashed = await read("owner", (tx) => tx`select id from app.widgets where id = 'w-trashed-probe'`, { before: (tx) => tx`insert into app.widgets (id, theme_id, kind, name, deleted_at) values ('w-trashed-probe', 't-paper', 'notice', '지운 위젯', now())` });
  expect(zero(trashed), "지운 위젯은 주인도 표로는 0줄(휴지통 문이 서버 그대로 읽어요)").toBe(true);
};

PROBES["G14"] = async () => {
  const l = line("G14");
  expect(await serverCount((tx) => tx`select id from app.widgets where out`)).toBeGreaterThan(0);
  for (const who of peopleOf(l)) {
    const got = await read(who, all("app.widgets"), { delegates: l.delegates });
    expect(zero(got), `G14 ${who}`).toBe(true);
    for (const w of leaks("G14")) expect(text(got), `G14 ${who} 표식`).not.toContain(w);
  }
  // 테마 표는 누구나(손님 포함 — 숨길 칸 없음)
  expect(zero(await read("guest", all("app.themes")))).toBe(false);
};

/* ── B11: 캘린더 · 디데이(0010 — 멤버부터 · 손님에게 보이기 스위치를 켜면 누구나) ── */

const CAL_TABLES = ["app.calendar_events", "app.calendar_stickers", "app.calendar_memos", "app.ddays"] as const;
/** 시험 자료의 캘린더 · 디데이 표식(일정 이름 · 이달 메모 · 디데이 이름 · 한 줄 글에 심은 낱말) */
async function calCanaries(): Promise<string[]> {
  const rows = await rolledBack(sql, (tx) => tx`
    select name as t from app.calendar_events union all select body from app.calendar_memos
    union all select name from app.ddays union all select line from app.ddays`);
  return [...new Set(rows.flatMap((r) => String(r.t).match(/CANARY-\d+/g) ?? []))];
}
const switches = (cal: boolean, dday: boolean) => (tx: TransactionSql) => tx`update app.home_public set guest_calendar = ${cal}, guest_dday = ${dday}`;

PROBES["H1-rows"] = async () => {
  const words = await calCanaries();
  expect(words.length, "시험 자료에 표식이 있어요").toBeGreaterThan(2);
  for (const t of CAL_TABLES) expect(await serverCount((tx) => tx`select 1 from ${tx(t)}`), `${t} 서버 그대로`).toBeGreaterThan(0);
  for (const who of peopleOf(line("H1-rows"))) {
    for (const t of CAL_TABLES) {
      const got = await read(who, all(t), { before: switches(false, false) });
      expect(zero(got), `H1-rows ${who} → ${t}`).toBe(true);
      for (const w of words) expect(text(got)).not.toContain(w);
    }
    // 일정 색은 누구나 줄을 읽어요(색 넷 — 이름은 문이 비워요 · H1 api)
    expect(zero(await read(who, all("app.calendar_colors"), { before: switches(false, false) })), `${who} 일정 색`).toBe(false);
  }
  // 스위치를 켜면 손님도 그 표만 읽어요(캘린더 → 일정 · 스티커 · 메모 / D-day → 디데이)
  expect(zero(await read("guest", all("app.calendar_events"), { before: switches(true, false) }))).toBe(false);
  expect(zero(await read("guest", all("app.ddays"), { before: switches(true, false) }))).toBe(true);
  expect(zero(await read("guest", all("app.ddays"), { before: switches(false, true) }))).toBe(false);
  expect(zero(await read("guest", all("app.calendar_memos"), { before: switches(false, true) }))).toBe(true);
};

PROBES["H5-rows"] = async () => {
  for (const who of peopleOf(line("H5-rows"))) {
    for (const t of [...CAL_TABLES, "app.calendar_colors"]) {
      const got = await read(who, all(t), { before: switches(false, false) });
      expect(got.kind === "rows" && got.rows.length, `H5-rows ${who} → ${t}`).toBe(await serverCount((tx) => tx`select 1 from ${tx(t)}`));
    }
  }
};

/* ── B12: 스티커 보관함 · 붙인 스티커(0011 — 앨범 글 스티커는 그 글을 읽을 수 있는 사람만 · app.sticker_ok) ── */

/** 주인만 읽는 앨범 글(주인의 비공개 사진)로 만든 스티커 하나 + 종이 테마에 붙인 줄(없던 일로 돌아가요) */
const albumSticker = async (tx: TransactionSql) => {
  await tx`insert into app.stickers (id, theme_id, img, name, ord) values ('t-stk-album', 't-paper', ${tx.json({ album_post: "p-사진-owner-private" })}, '앨범 스티커', 90)`;
  await tx`insert into app.placed_stickers (id, theme_id, sticker_id, x, y, w, rot, z) values ('t-ps-album', 't-paper', 't-stk-album', 10, 10, 80, 0, 50)`;
};

/** B13: 알림 · 알림 설정 · 기기 줄 — 본인 줄만(주인도 남의 줄 0 · 손님 쪽 0). 멤버 1의 설정 · 기기 줄은 해 보는 동안만 넣어요(없던 일로 돌아가요) */
const g11Rows = async (tx: TransactionSql) => {
  await tx`insert into app.sessions (token_hash, member_id, keep, expires_at) values ('t-g11-session-hash-00000001', 'u-mem1', true, now() + interval '1 day')`;
  await tx`insert into app.notify_prefs (member_id, kinds, site) values ('u-mem1', '{"memo": false}'::jsonb, false)`;
  await tx`
    insert into app.push_devices (endpoint, member_id, session_hash, p256dh, auth, ua)
    values ('https://fcm.googleapis.com/fcm/send/t-g11', 'u-mem1', 't-g11-session-hash-00000001', ${"B".repeat(87)}, ${"A".repeat(22)}, 'CANARY-g11 기기')`;
};
PROBES["G11"] = async () => {
  const tables = ["app.notifications", "app.notify_prefs", "app.push_devices"] as const;
  const own = { "app.notifications": "to_id", "app.notify_prefs": "member_id", "app.push_devices": "member_id" } as const;
  expect(await serverCount((tx) => tx`select id from app.notifications where to_id = 'u-mem1'`)).toBeGreaterThan(0);
  for (const who of peopleOf(line("G11"))) {
    for (const t of tables) {
      const got = await read(who, (tx) => tx`select * from ${tx(t)} where ${tx(own[t])} = 'u-mem1'`, { before: g11Rows });
      expect(zero(got), `G11 ${who} → ${t}`).toBe(true);
      // 그 사람에게 읽히는 줄은 모두 그 사람 것(남의 줄 0)
      const mine = await read(who, all(t), { before: g11Rows });
      if (mine.kind === "rows") for (const r of mine.rows) expect(r[own[t]], `G11 ${who} → ${t} 남의 줄`).toBe(PERSON_ID[who]);
      for (const w of leaks("G11")) expect(text(mine), `G11 ${who} 표식`).not.toContain(w);
    }
  }
  // 본인은 자기 줄을 읽어요
  for (const t of tables) {
    const got = await read("member1", all(t), { before: g11Rows });
    expect(got.kind === "rows" && got.rows.length > 0 && got.rows.every((r) => r[own[t]] === "u-mem1"), `G11 본인 → ${t}`).toBe(true);
  }
};

/** 공지 읽음 줄 — 멤버 1 · 공동 작성자 · 주인이 하나씩(멤버 1의 줄은 있을 수 없는 줄이지만 "남의 줄 0"을 보려고 넣어요) */
const noticeRows = async (tx: TransactionSql) => {
  await tx`insert into app.notice_reads (member_id, notice_id) values (${PERSON_ID.member1}, 'n-z41'), (${PERSON_ID.co}, 'n-z41'), (${PERSON_ID.owner}, 'n-z41')`;
};
PROBES["Z41-rows"] = async () => {
  for (const who of peopleOf(line("Z41-rows"))) {
    const got = await read(who, all("app.notice_reads"), { before: noticeRows });
    const id = PERSON_ID[who];
    if (who === "owner" || who === "co") {
      // 공지를 보는 사람은 자기 줄 하나만(남의 줄 0)
      expect(got.kind === "rows" && got.rows.length === 1 && got.rows[0]!.member_id === id, `Z41-rows ${who} 내 줄만`).toBe(true);
    } else {
      expect(zero(got), `Z41-rows ${who} → 0줄`).toBe(true);
    }
  }
};

PROBES["G21-rows"] = async () => {
  for (const who of peopleOf(line("G21-rows"))) {
    const s = await read(who, (tx) => tx`select * from app.stickers where id = 't-stk-album'`, { before: albumSticker });
    expect(zero(s), `G21-rows ${who} 보관함`).toBe(true);
    const p = await read(who, (tx) => tx`select * from app.placed_stickers where sticker_id = 't-stk-album'`, { before: albumSticker });
    expect(zero(p), `G21-rows ${who} 붙인 것`).toBe(true);
    // 직접 올린 꾸밈 그림 스티커 · 그 스티커를 붙인 줄은 누구나(되는 것도)
    const d = await read(who, all("app.stickers"), { before: albumSticker });
    expect(d.kind === "rows" && d.rows.length, `G21-rows ${who} 꾸밈 그림 스티커`).toBe((await serverCount((tx) => tx`select id from app.stickers`)));
    expect(zero(await read(who, all("app.placed_stickers"), { before: albumSticker })), `${who} 붙인 꾸밈 스티커`).toBe(false);
  }
  // 그 글을 읽는 주인은 앨범 스티커와 붙인 줄을 읽어요 · 글을 휴지통으로 보내면 주인에게도 0
  const own = await read("owner", (tx) => tx`select s.id from app.stickers s join app.placed_stickers p on p.sticker_id = s.id where s.id = 't-stk-album'`, { before: albumSticker });
  expect(own.kind === "rows" && own.rows.length).toBe(1);
  const trashed = await read("owner", (tx) => tx`select id from app.stickers where id = 't-stk-album'`, {
    before: async (tx) => {
      await albumSticker(tx);
      await tx`update app.posts set deleted_at = now() where id = 'p-사진-owner-private'`;
    },
  });
  expect(zero(trashed), "휴지통에 간 글의 스티커").toBe(true);
  // 배너 목록은 누구나
  for (const who of ["guest", "left"] as const) expect(zero(await read(who, all("app.link_banners"))), `${who} 배너 목록`).toBe(false);
};

/** 세계형 줄(since W…)의 안쪽 읽기는 세계 시험이 맡아요(tests/db/world.test.ts — 세계를 넣은 홈에서) */
const home = (l: Line) => l.via.includes("inner") && !l.since.startsWith("W");

describe("정답지 — 그 사람으로 내려가서 읽기(inner)", () => {
  it("inner 줄마다 해 보는 일이 있고, 남는 것도 없어요", () => {
    const want = SHEET.filter(home).map((l) => l.id).sort();
    expect(Object.keys(PROBES).sort()).toEqual(want);
  });

  it("안쪽 읽기 표의 목록이 DB의 권한 · 정답지와 같아요(안쪽 읽기 표 = 읽기 규칙이 있는 표)", async () => {
    const rows = await sql`
      select n.nspname || '.' || c.relname as name, exists (select 1 from pg_policy p where p.polrelid = c.oid) as has_policy,
        -- 칸마다 준 권한도 세요(대화방 · 메시지는 안 여는 칸이 있어서 칸마다 열어요 — 0023)
        (has_table_privilege('app_reader', c.oid, 'SELECT') or has_any_column_privilege('app_reader', c.oid, 'SELECT')) as can_read
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = any(${OUR_SCHEMAS}) and c.relkind in ('r', 'p')
      order by 1`;
    for (const r of rows) {
      const inner = INNER_TABLES.includes(r.name as string);
      expect(r.can_read, `${r.name} 읽기 권한`).toBe(inner);
      expect(r.has_policy, `${r.name} 읽기 규칙`).toBe(inner);
    }
  });

  it.each(SHEET.filter(home))("$id: $say", async (l) => {
    await PROBES[l.id]!();
  });
});

describe("B4 — 글을 읽는 규칙이 세 군데에서 같은 답(D7 2장 2번)", () => {
  it("사람마다: 글 표의 읽기 규칙(그 사람으로 내려가서) = 한 줄씩 묻는 함수(post_row_ok) = 화면의 can()(가짜 자료)", async () => {
    const { buildSeed } = await import("@/lib/data/fake/seed");
    const { readableBy, postTargetOf } = await import("@/lib/data/readCore");
    const { viewerFor } = await import("@/lib/data/fake/targets");
    const d = buildSeed();
    for (const who of PEOPLE) {
      const id = PERSON_ID[who];
      // 차례는 DB의 글자 정렬(언어 설정)마다 달라요 — 여기서는 모두 같은 자바스크립트 차례로 맞춰 견줘요.
      const byRule = codeOrder(ids(await read(who, (tx) => tx`select id from app.posts`)));
      const byFn = (await rolledBack(sql, async (tx) => {
        await tx`select set_config('app.viewer_id', ${id ?? ""}, true), set_config('app.pass_key', '', true)`;
        return tx`select id from app.posts where app.post_row_ok(id, board_id, vis, author_id, deleted_at)`;
      })).map((r) => r.id as string);
      byFn.sort(codeCmp);
      const v = viewerFor(d, who === "co2" || who === "left" ? null : id);
      const owner = (a: string | null) => d.members.some((m) => m.id === a && m.role === "owner");
      const byCan = d.posts
        .filter((p) => {
          const b = d.boards.find((x) => x.id === p.board_id)!;
          return readableBy(v, postTargetOf(p, b, owner(p.author_id), false));
        })
        .map((p) => p.id)
        .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
      expect(byFn, `${who} — 함수와 규칙`).toEqual(byRule);
      if (who !== "co2" && who !== "left") expect(byRule, `${who} — 규칙과 can()`).toEqual(byCan);
    }
  });
});

describe("정답지 — B1에서 생긴 자리(D10)", () => {
  it(`Z6: ${line("Z6").say}`, async () => {
    // 역할을 갈아입을 수 있나는 "그 역할의 구성원인가"로 정해져요(Supabase의 자료 길은 authenticator로 들어와 바깥 역할로만 갈아입어요).
    // 시험용 DB에서는 최고 관리자로 흉내 내는 터라 직접 갈아입어 보는 것으로는 알 수 없어서, 구성원인지를 DB에 물어요.
    const rows = await sql`
      select r.rolname as role, pg_has_role(r.oid, 'app_reader', 'MEMBER') as member, pg_has_role(r.oid, 'app_reader', 'USAGE') as uses
      from pg_roles r where r.rolname = any(${["anon", "authenticated", "service_role", "authenticator"]})`;
    expect(rows.length).toBeGreaterThanOrEqual(3);
    for (const r of rows) expect([r.member, r.uses], `Z6 ${r.role}`).toEqual([false, false]);
    // 그리고 그 역할은 로그인할 수 없어요(비밀번호 없음 · 밖에서 들어오는 길 없음)
    const [me] = await sql`select rolcanlogin, rolsuper, rolbypassrls, rolinherit from pg_roles where rolname = 'app_reader'`;
    expect(me).toMatchObject({ rolcanlogin: false, rolsuper: false, rolbypassrls: false });
  });

  it(`Z8: ${line("Z8").say}`, async () => {
    const attempt = (q: (tx: TransactionSql) => Promise<unknown>) =>
      rolledBack(sql, async (tx) => {
        try {
          await q(tx);
          return "done";
        } catch (e) {
          return (e as { code?: string }).code ?? "?";
        }
      });
    expect(await attempt((tx) => tx`update app.audit_log set action = 'changed'`)).toBe("42501");
    expect(await attempt((tx) => tx`delete from app.audit_log`)).toBe("42501");
    expect(await attempt((tx) => tx`truncate app.audit_log`)).toBe("42501");
    // 넣기는 돼요(덧붙이기) · 정리하는 일은 표시를 켠 거래에서만 지워요
    expect(await attempt((tx) => tx`insert into app.audit_log (action) values ('t.probe')`)).toBe("done");
    expect(
      await attempt(async (tx) => {
        await tx`select set_config('app.audit_cleanup', 'on', true)`;
        await tx`delete from app.audit_log where at < now() + interval '1 day'`;
      }),
    ).toBe("done");
    // 없던 일로 돌렸으니 줄은 그대로예요
    expect(((await sql`select count(*)::int as n from app.audit_log`)[0]!.n as number)).toBeGreaterThanOrEqual(2);
  });

  it(`Z11: ${line("Z11").say}`, async () => {
    const doors: DoorList = {
      /** 조건을 빠뜨린 읽기 문(버그 흉내): 멤버 표를 통째로 읽어 그대로 돌려줘요 */
      peek_members: defineDoor<null, unknown>({ name: "peek_members", mode: "read", open: "anyone", input: () => ({ ok: true, value: null }), run: async (ctx) => ({ ok: true, data: await ctx.tx`select id, login_id, answer from app.members order by id` }) }),
      /** 읽기 문이 쓰려고 함 */
      peek_write: defineDoor<null, null>({ name: "peek_write", mode: "read", open: "anyone", input: () => ({ ok: true, value: null }), run: async (ctx) => {
        await ctx.tx`update app.home_public set name = 'changed'`;
        return { ok: true, data: null };
      } }),
      /** 읽기 문이 아무도 못 읽는 자리를 보려고 함 */
      peek_secret: defineDoor<null, unknown>({ name: "peek_secret", mode: "read", open: "anyone", input: () => ({ ok: true, value: null }), run: async (ctx) => ({ ok: true, data: await ctx.tx`select * from app.home_secrets` }) }),
      /** 서버 그대로 읽는 문(적어 둔 것만) — 규칙 없이 다 읽혀요. 그래서 이런 문은 can()과 정답지 줄이 꼭 있어야 해요 */
      count_members: defineDoor<null, { n: number }>({ name: "count_members", mode: "read", open: "anyone", reads: "server", input: () => ({ ok: true, value: null }), run: async (ctx) => ({ ok: true, data: { n: (await ctx.tx`select id from app.members`).length } }) }),
    };
    const call = async (name: string, viewer: Viewer) => {
      const req = new Request(`http://home.test/api/door/${name}`, { method: "POST", headers: { "content-type": "application/json", host: "home.test", origin: "http://home.test", "sec-fetch-site": "same-origin" }, body: '{"args":[]}' });
      return handleDoorRequest(req, name, { doors, db: () => sql, viewer: fixedViewer(viewer), log: () => {} });
    };
    const member: Viewer = { ...GUEST, id: PERSON_ID.member1, role: "member" };
    const mine = (await (await call("peek_members", member)).json()) as Result<{ id: string }[]>;
    expect(mine.ok && mine.data.map((r) => r.id)).toEqual([PERSON_ID.member1]);
    expect(JSON.stringify(mine)).not.toContain(CANARY_B1.answer);
    const guest = (await (await call("peek_members", GUEST)).json()) as Result<unknown[]>;
    expect(guest.ok && guest.data).toEqual([]);
    const owner = (await (await call("peek_members", { ...GUEST, id: PERSON_ID.owner, role: "owner" })).json()) as Result<unknown[]>;
    expect(owner.ok && owner.data.length).toBe(((await sql`select count(*)::int as n from app.members`)[0]!.n as number));
    // 쓰기 · 아무도 못 읽는 자리는 서버 오류(정해진 글만) · 저장 0
    expect((await call("peek_write", { ...GUEST, id: PERSON_ID.owner, role: "owner" })).status).toBe(500);
    expect(((await sql`select name from app.home_public`)[0]!.name as string)).not.toBe("changed");
    const secret = await call("peek_secret", { ...GUEST, id: PERSON_ID.owner, role: "owner" });
    expect(secret.status).toBe(500);
    expect(await secret.text()).toBe('{"error":"server"}');
    // 서버 그대로 읽는 문은 손님이 불러도 전부 세요 — 그래서 처음 값이 아니에요
    const n = (await (await call("count_members", GUEST)).json()) as Result<{ n: number }>;
    expect(n.ok && n.data.n).toBeGreaterThan(5);
    // 다음 요청에 앞 요청의 "지금 보는 사람"이 남지 않아요(연결을 같이 써도)
    const again = (await (await call("peek_members", GUEST)).json()) as Result<unknown[]>;
    expect(again.ok && again.data).toEqual([]);
  });

  it("손님을 포함한 사람 목록 전부에 시험 자료의 번호가 있어요", () => {
    expect(Object.keys(PERSON_ID).sort()).toEqual([...PEOPLE].sort());
  });
});
