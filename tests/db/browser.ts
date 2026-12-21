import type { Sql } from "postgres";
import { expect } from "vitest";
import * as fakeDoors from "@/lib/data/fake";
import { FAKE_LOGIN_PASSWORD } from "@/lib/data/fake/seed";
import { clearPasses, setSession } from "@/lib/data/fake/store";
import type { Result } from "@/lib/data/types";
import { DOORS } from "@/lib/server/doors";
import { handleDoorRequest } from "@/lib/server/handle";
import { PASS_COOKIE } from "@/lib/server/passes";
import { SESSION_COOKIE, resolveWho } from "@/lib/server/session";
import type { Person } from "../access/types";
import { meteredDb, type doorMeter } from "../budget/meter";
import { CANARY_B1, PERSON_ID } from "../seed/people";

/**
 * 서버 문 · 가짜 문을 정답지 줄대로 불러 보는 도구(B2에서 만들고 B3에서 파일로 뺌 — account.test.ts · members.test.ts가 같이 써요).
 *
 * - 서버 문은 진짜 길과 똑같이 불러요: 문 틀(handleDoorRequest) + 로그인 표시 쿠키(resolveWho) + 시험용 DB.
 *   브라우저 하나 = 쿠키 하나 + 접속한 곳 하나(`Browser`). 접속한 곳을 바꾸면 "다른 곳"이에요.
 * - 가짜 문은 화면이 부르는 그대로(문 앞 한 걸음 `_beforeDoor`까지).
 * - 시험이 DB를 바꾸면 `restoreDb`로 처음 모습으로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */

export type R = Result<unknown> & Record<string, unknown>;
export const PW = FAKE_LOGIN_PASSWORD;
export const LOGIN: Record<Exclude<Person, "guest" | "left">, string> = {
  pending: "sprout",
  rejected: "pebble",
  world_only: "wanderer",
  member1: "chestnut",
  member2: "ginkgo",
  co: "acorn",
  co2: "hazelnut",
  owner: "pinecone",
};

let ipSeq = 10;
export const freshIp = () => `198.51.100.${ipSeq++ % 250}`;

/** 브라우저 하나를 만드는 틀 — 시험 파일마다 자기 DB 연결 · (있으면) 예산 재는 틀을 넘겨요 */
export function browserKit(sql: Sql, metering: () => ReturnType<typeof doorMeter> | null = () => null) {
  class Browser {
    token: string | null = null;
    /** 비밀번호 글의 통과 쿠키(B4 — 글 비밀번호를 풀면 생겨요) */
    passToken: string | null = null;
    lastSetCookie: string | null = null;
    constructor(public ip = freshIp()) {}
    async call(name: string, ...args: unknown[]): Promise<{ status: number; body: R; headers: Headers }> {
      const headers: Record<string, string> = { "content-type": "application/json", host: "home.test", origin: "http://home.test", "sec-fetch-site": "same-origin", "x-forwarded-for": this.ip };
      const jar = [this.token ? `${SESSION_COOKIE}=${this.token}` : "", this.passToken ? `${PASS_COOKIE}=${this.passToken}` : ""].filter(Boolean);
      if (jar.length) headers.cookie = jar.join("; ");
      const req = new Request(`http://home.test/api/door/${name}`, { method: "POST", headers, body: JSON.stringify({ args }) });
      const m = metering();
      const res = await handleDoorRequest(req, name, { doors: DOORS, db: () => (m ? meteredDb(sql, m.onRows) : sql), viewer: resolveWho, log: process.env.DOOR_LOG ? console.error : () => {}, meter: m?.meter });
      const all = res.headers.getSetCookie();
      const sc = all.find((c) => c.startsWith(`${SESSION_COOKIE}=`)) ?? null;
      this.lastSetCookie = sc;
      if (sc) this.token = sc.split(";")[0]!.slice(SESSION_COOKIE.length + 1) || null;
      const pc = all.find((c) => c.startsWith(`${PASS_COOKIE}=`));
      if (pc) this.passToken = pc.split(";")[0]!.slice(PASS_COOKIE.length + 1) || null;
      return { status: res.status, body: (await res.json()) as R, headers: res.headers };
    }
    async signIn(who: keyof typeof LOGIN, keep = false, password = PW) {
      const r = await this.call("sign_in", { login_id: LOGIN[who], password, keep });
      expect(r.body.ok, `${who} 로그인`).toBe(true);
      return r;
    }
  }
  return { Browser };
}
export type Browser = InstanceType<ReturnType<typeof browserKit>["Browser"]>;

/** 가짜 문 — 문 앞 한 걸음(_beforeDoor)까지 화면이 부르는 그대로 */
export async function fake(name: string, ...args: unknown[]): Promise<R> {
  const stop = fakeDoors._beforeDoor(name);
  if (stop) return stop as R;
  return (await (fakeDoors as unknown as Record<string, (...a: unknown[]) => Promise<R>>)[name]!(...args)) as R;
}
export function fakeAs(who: Person) {
  setSession({ id: who === "guest" ? null : PERSON_ID[who], keepLogin: false });
  clearPasses();
}

/* ── 처음 모습을 적어 두고 시험마다 돌려놔요 ─────────────────────── */

export type Snap = {
  home_public: Record<string, unknown>;
  home_private: Record<string, unknown>;
  invites: Record<string, unknown>[];
  secrets: Record<string, unknown>[];
  people: Record<string, unknown>[];
  audit: number;
  /** 쓴 사람 · 지운 사람 칸(B4) — 멤버를 내보내는 시험이 끝나면 "나간 멤버"로 비었던 칸을 처음 모습으로 돌려놔요 */
  authors: Record<"posts" | "comments" | "memo_entries" | "boards" | "files", { id: string; a: string | null; d: string | null }[]>;
  /** 메모의 본 곳(B7) — 멤버 줄을 지우면 같이 지워져요(on delete cascade). 시험 자료의 줄을 되살려요 */
  seen: Record<string, unknown>[];
  /** 쓰던 글(B6) — 멤버 줄을 지우면 같이 지워져요(on delete cascade). 시험 자료의 표식 줄(seedDb extras)을 되살려요(B7에서 더함 — 시험 파일의 차례에 따라 E8-b가 떨어지던 것) */
  drafts: Record<string, unknown>[];
  /** 기억한 로그 글 모양 · 리플레이북 설정 묶음(B9) — 멤버 줄을 지우면 같이 지워져요. 시험 자료의 표식 줄(seedDb extras)을 되살려요 */
  styles: Record<string, unknown>[];
  books: Record<string, unknown>[];
  /** 알림 · 알림 설정(B13) — 댓글 · 메모 잇기 · 가입 신청 시험이 알림을 만들고, 멤버 줄을 지우면 같이 지워져요. 처음 모습으로 통째로 */
  notes: Record<string, unknown>[];
  prefs: Record<string, unknown>[];
};

/** 멤버 줄을 지우면(내보내기 · 탈퇴) 글 · 댓글 · 메모 낱장 · 게시판의 쓴 사람 · 지운 사람 칸이 비어요(on delete set null) — 그 칸만 따로 적어 둬요 */
async function authorsOf(sql: Sql): Promise<Snap["authors"]> {
  const pick = async (q: Promise<readonly Record<string, unknown>[]>) => (await q).map((r) => ({ id: r.id as string, a: (r.a as string | null) ?? null, d: (r.d as string | null) ?? null }));
  return {
    posts: await pick(sql`select id, author_id as a, deleted_by as d from app.posts`),
    comments: await pick(sql`select id, author_id as a, deleted_by as d from app.comments`),
    memo_entries: await pick(sql`select id, author_id as a, deleted_by as d from app.memo_entries`),
    boards: await pick(sql`select id, null as a, deleted_by as d from app.boards`),
    // 올린 사람 칸(B5) — 멤버를 내보내면 비어요(on delete set null)
    files: await pick(sql`select id, owner_id as a, null as d from app.files`),
  };
}

export async function snapshotDb(sql: Sql): Promise<Snap> {
  const [hp] = await sql`select name, join_mode, join_q, age_on, age_text from app.home_public`;
  const [hq] = await sql`select installed_at, home_id, delegates, tz from app.home_private`;
  return {
    home_public: hp!,
    home_private: hq!,
    invites: [...(await sql`select * from app.invite_codes`)],
    secrets: [...(await sql`select member_id, pw_hash from app.member_secrets`)],
    people: [...(await sql`select * from app.members`)],
    audit: (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number,
    authors: await authorsOf(sql),
    seen: [...(await sql`select member_id, post_id, seen_at from app.memo_seen`)],
    drafts: [...(await sql`select id, owner_id, board_id, post_id, data, saved_at from app.drafts`)],
    styles: [...(await sql`select owner_id, board_id, type, updated_at from app.log_styles`)],
    books: [...(await sql`select id, owner_id, name, settings, updated_at from app.book_presets`)],
    notes: [...(await sql`select * from app.notifications`)],
    prefs: [...(await sql`select * from app.notify_prefs`)],
  };
}

export async function restoreDb(sql: Sql, snap: Snap): Promise<void> {
  await sql`delete from app.sessions`; // 기기 알림 기기 줄도 같이 지워져요(로그인 줄에 매어 둠 — B13)
  await sql`delete from app.rate_counters where key_hash <> ${CANARY_B1.rate}`;
  await sql`delete from app.reset_codes where member_id <> 'u-mem1'`;
  await sql`delete from app.members where id <> all(${snap.people.map((p) => p.id as string)})`;
  for (const p of snap.people) {
    const cols = Object.keys(p);
    await sql`insert into app.members ${sql(p, ...cols)} on conflict (id) do update set ${sql(p, ...cols.filter((c) => c !== "id"))}`;
  }
  for (const s of snap.secrets) await sql`insert into app.member_secrets ${sql(s, "member_id", "pw_hash")} on conflict (member_id) do update set pw_hash = excluded.pw_hash`;
  // 멤버를 내보내면 같이 지워지는 표식 줄(다시 정하기 코드 · seedDb의 extras)을 되살려요
  await sql`
    insert into app.reset_codes (member_id, code_hash, made_by, expires_at)
    values ('u-mem1', ${CANARY_B1.reset}, 'u-owner', now() + interval '30 minutes')
    on conflict (member_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at`;
  for (const r of snap.drafts)
    await sql`
      insert into app.drafts (id, owner_id, board_id, post_id, data, saved_at)
      values (${r.id as string}, ${r.owner_id as string}, ${r.board_id as string}, ${(r.post_id as string | null) ?? null}, ${sql.json(r.data as never)}, ${r.saved_at as Date})
      on conflict (id) do nothing`;
  await sql`delete from app.log_styles`;
  for (const r of snap.styles) await sql`insert into app.log_styles (owner_id, board_id, type, updated_at) values (${r.owner_id as string}, ${r.board_id as string}, ${sql.json(r.type as never)}, ${r.updated_at as Date})`;
  await sql`delete from app.book_presets`;
  for (const r of snap.books) await sql`insert into app.book_presets (id, owner_id, name, settings, updated_at) values (${r.id as string}, ${r.owner_id as string}, ${r.name as string}, ${sql.json(r.settings as never)}, ${r.updated_at as Date})`;
  await sql`delete from app.notifications`;
  if (snap.notes.length) await sql`insert into app.notifications select * from jsonb_populate_recordset(null::app.notifications, ${sql.json(snap.notes as never)})`;
  await sql`delete from app.notify_prefs`;
  if (snap.prefs.length) await sql`insert into app.notify_prefs select * from jsonb_populate_recordset(null::app.notify_prefs, ${sql.json(snap.prefs as never)})`;
  for (const r of snap.seen) await sql`insert into app.memo_seen ${sql(r, "member_id", "post_id", "seen_at")} on conflict (member_id, post_id) do update set seen_at = excluded.seen_at`;
  await sql`update app.home_public set ${sql(snap.home_public, ...Object.keys(snap.home_public))}`;
  await sql`update app.home_private set installed_at = ${snap.home_private.installed_at as Date}, home_id = ${snap.home_private.home_id as string}, delegates = ${sql.json(snap.home_private.delegates as never)}, tz = ${snap.home_private.tz as string | null}`;
  await sql`delete from app.invite_codes`;
  for (const c of snap.invites) await sql`insert into app.invite_codes ${sql(c, ...Object.keys(c))}`;
  await sql.begin(async (tx) => {
    await tx`select set_config('app.audit_cleanup', 'on', true)`;
    await tx`delete from app.audit_log where id > ${snap.audit}`;
  });
  // 쓴 사람 · 지운 사람 칸(멤버를 다시 넣어도 "나간 멤버"로 비었던 칸은 저절로 안 돌아와요)
  const back = async (table: "posts" | "comments" | "memo_entries", rows: Snap["authors"]["posts"]) => {
    if (!rows.length) return;
    await sql`
      update ${sql(`app.${table}`)} t set author_id = x.a, deleted_by = x.d
      from unnest(${rows.map((r) => r.id)}::text[], ${rows.map((r) => r.a) as string[]}::text[], ${rows.map((r) => r.d) as string[]}::text[]) as x(id, a, d)
      where t.id = x.id and (t.author_id is distinct from x.a or t.deleted_by is distinct from x.d)`;
  };
  await back("posts", snap.authors.posts);
  await back("comments", snap.authors.comments);
  await back("memo_entries", snap.authors.memo_entries);
  const fl = snap.authors.files;
  if (fl.length)
    await sql`
      update app.files t set owner_id = x.a
      from unnest(${fl.map((r) => r.id)}::text[], ${fl.map((r) => r.a) as string[]}::text[]) as x(id, a)
      where t.id = x.id and t.owner_id is distinct from x.a`;
  const b = snap.authors.boards;
  if (b.length)
    await sql`
      update app.boards t set deleted_by = x.d
      from unnest(${b.map((r) => r.id)}::text[], ${b.map((r) => r.d) as string[]}::text[]) as x(id, d)
      where t.id = x.id and t.deleted_by is distinct from x.d`;
}
