import { randomBytes } from "node:crypto";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { JOIN_FLOOD, JOIN_TRY, POSTPW_LOCK } from "@/lib/config/limits";
import { FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, mutate } from "@/lib/data/fake/store";
import { _setHashCostForTests } from "@/lib/server/password";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { PERSON_ID } from "../seed/people";
import { LOGIN, browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";

/**
 * 정답지 — SEC1(V1 보안 점검 1차에서 찾은 구멍 — 27 문서 2장 가 · 나 · 라)의 줄을 **서버 문**(api)과 **가짜 문**(fake)에 해 봐요.
 *
 * - 고치기 전에 이 줄부터 만들었어요(떨어지는 시험이 먼저 — 27 문서 7장 1번). 고친 뒤에는 다시 열리지 않게 지켜요.
 * - 줄마다 해 보는 일은 아래 PROBES에 줄 번호로 있어요. SEC1에서 켠 줄이 여기 없으면 떨어져요.
 * - 시험이 DB를 바꾸면 끝날 때 처음 모습으로 돌려놔요(같은 DB를 다른 시험 파일이 이어 써요).
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
const { Browser } = browserKit(sql);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const text = (x: unknown) => JSON.stringify(x);
const blocks = (s: string) => ({ v: 1, blocks: [{ t: "p", c: [{ text: s }] }] });
/** 모양은 맞지만 서버가 만든 적 없는 로그인 표시(지어낸 쿠키) */
const forgedToken = () => randomBytes(32).toString("base64url");

/** 비어 있는 칸(null · undefined)을 덜어 낸 모양 — 두 문의 답을 견줄 때 */
function norm(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(norm);
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, norm(v)]));
  return x;
}

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}
async function as(who: Person, spec?: Spec, ip?: string): Promise<Browser> {
  if (spec) await setDelegates(spec);
  const b = ip ? new Browser(ip) : new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as keyof typeof LOGIN);
  fakeAs(who);
  return b;
}
async function sameAnswer(b: Browser, name: string, args: unknown[], want?: unknown): Promise<R> {
  const s = (await b.call(name, ...args)).body;
  const f = await fake(name, ...args);
  expect(norm(s), `서버 ${name}(${text(args)})`).toEqual(norm(f));
  if (want !== undefined) expect(s, name).toEqual(want);
  return s;
}
/** 휴지통 목록 — 같은 때 지운 줄의 차례는 두 문이 달라서(가짜 = 넣은 차례 · 서버 = 번호 차례) 번호 차례로 놓고 견줘요 */
async function sameTrash(b: Browser): Promise<R> {
  const s = (await b.call("trash_list")).body;
  const f = await fake("trash_list");
  const byId = (r: R) => (r.ok ? [...(r.data as { id: string }[])].sort((x, y) => x.id.localeCompare(y.id)).map(norm) : r);
  expect(byId(s), "휴지통 목록(서버 = 가짜)").toEqual(byId(f));
  return s;
}
const wrongLeft = (left: number) => ({ ok: false, error: "blocked", reason: left <= 0 ? "locked" : "wrong", left });
const LOCKED = { ok: false, error: "blocked", reason: "locked", left: 0 };

/* ── 처음 모습(댓글 · 메모 낱장 · 통과표 — 그 밖은 restoreDb) ───── */

type Rows = Record<string, unknown>[];
let snap: Snap;
let comments: Rows;
let entries: Rows;
async function restoreContent() {
  await sql`delete from app.post_passes`;
  await sql`delete from app.comments where id <> all(${comments.map((c) => c.id as string)})`;
  await sql`delete from app.memo_entries where id <> all(${entries.map((e) => e.id as string)})`;
  for (const c of comments) await sql`update app.comments set deleted_at = ${c.deleted_at as Date | null}, deleted_by = ${c.deleted_by as string | null} where id = ${c.id as string}`;
  for (const e of entries) await sql`update app.memo_entries set deleted_at = ${e.deleted_at as Date | null}, deleted_by = ${e.deleted_by as string | null} where id = ${e.id as string}`;
}
beforeAll(async () => {
  snap = await snapshotDb(sql);
  comments = [...(await sql`select id, deleted_at, deleted_by from app.comments`)];
  entries = [...(await sql`select id, deleted_at, deleted_by from app.memo_entries`)];
});
beforeEach(() => {
  _resetAllForTests();
  fakeAs("guest");
});
afterEach(async () => {
  await restoreContent();
  await restoreDb(sql, snap);
});
afterAll(async () => {
  await restoreContent();
  await restoreDb(sql, snap);
  await sql.end();
});

/* ── 줄마다 해 보는 일 ─────────────────────────────────────── */

const SECRET_COMMENT = "CANARY-9911 지운 댓글의 앞머리";
const SECRET_ENTRY = "CANARY-9912 지운 낱장의 앞머리";

const PROBES: Record<string, () => Promise<void>> = {
  /** 27 문서 2장 가 — 잠금을 세는 열쇠가 "쿠키 글자"가 아니라 "진짜 로그인한 사람(없으면 손님)" */
  "C6-b": async () => {
    // ① 손님: 지어낸 로그인 쿠키를 매번 바꿔 보내도 같은 손님으로 세요 → POSTPW_LOCK번째에 잠기고, 그 뒤에는 맞는 비밀번호도 거절
    const g = await as("guest");
    for (let i = 1; i <= POSTPW_LOCK.tries; i++) {
      g.token = forgedToken();
      await sameAnswer(g, "post_unlock", ["p-일기-pw", "wrong-pw"], wrongLeft(POSTPW_LOCK.tries - i));
    }
    g.token = forgedToken();
    await sameAnswer(g, "post_unlock", ["p-일기-pw", FAKE_POST_PASSWORD], LOCKED);
    g.token = null;
    expect((await g.call("post_unlock", "p-일기-pw", FAKE_POST_PASSWORD)).body, "쿠키를 빼도 같은 손님").toEqual(LOCKED);
    expect((await g.call("get_post", "p-일기-pw")).body).toMatchObject({ ok: false, error: "locked" });
    // 다른 비밀번호 글은 그 글의 횟수로(글마다 따로)
    expect((await g.call("post_unlock", "p-기록-pw", "wrong-pw")).body).toEqual(wrongLeft(POSTPW_LOCK.tries - 1));

    // ② 로그인한 멤버: 틀리는 사이사이 다시 로그인해도(새 로그인 표시 = 새 쿠키) 같은 사람으로 세요
    _resetAllForTests();
    let m = await as("member2");
    const ip = m.ip;
    for (let i = 1; i <= POSTPW_LOCK.tries; i++) {
      await sameAnswer(m, "post_unlock", ["p-memo-pw", "wrong-pw"], wrongLeft(POSTPW_LOCK.tries - i));
      m = new Browser(ip);
      await m.signIn("member2"); // 같은 곳 · 같은 사람 · 새 로그인
    }
    await sameAnswer(m, "post_unlock", ["p-memo-pw", FAKE_POST_PASSWORD], LOCKED);
    // 같은 곳의 다른 사람 · 같은 곳의 손님은 자기 횟수로(남을 대신 잠그지 못해요)
    const other = await as("member1", undefined, ip);
    expect((await other.call("post_unlock", "p-memo-pw", "x")).body, "쓴 사람은 이미 열림").toEqual({ ok: true, data: { id: "p-memo-pw" } });
    const co = await as("co", undefined, ip);
    expect((await co.call("post_unlock", "p-memo-pw", "wrong-pw")).body).toEqual(wrongLeft(POSTPW_LOCK.tries - 1));
    expect((await new Browser(ip).call("post_unlock", "p-memo-pw", "wrong-pw")).body).toEqual(wrongLeft(POSTPW_LOCK.tries - 1));
    // 맞히면 그 사람의 횟수가 지워져요(다음에 틀리면 처음부터)
    expect((await co.call("post_unlock", "p-memo-pw", FAKE_POST_PASSWORD)).body).toEqual({ ok: true, data: { id: "p-memo-pw" } });
    const again = await as("co", undefined, ip);
    expect((await again.call("post_unlock", "p-memo-pw", "wrong-pw")).body).toEqual(wrongLeft(POSTPW_LOCK.tries - 1));
  },

  /** 27 문서 2장 라 — 값이 틀려 거절된 신청도 접속한 곳마다 세요 */
  "A9-b": async () => {
    const ip = new Browser().ip;
    const taken = { nickname: "새 이웃", login_id: LOGIN.member1, password: "longpassword1", password2: "longpassword1", answer: "", age_ok: true };
    const reasons = (rs: R[]) => rs.map((r) => (r.ok ? "ok" : `${r.error}:${r.reason ?? ((r.fields as string[] | undefined) ?? []).join(",")}`));
    const out: R[] = [];
    const fakeOut: R[] = [];
    for (let i = 0; i <= JOIN_TRY.perHour; i++) {
      out.push((await new Browser(ip).call("join_apply", { ...taken, login_id: i % 2 ? LOGIN.member1 : LOGIN.owner })).body);
      fakeAs("guest");
      fakeOut.push(await fake("join_apply", { ...taken, login_id: i % 2 ? LOGIN.member1 : LOGIN.owner }));
    }
    expect(reasons(out)).toEqual([...Array(JOIN_TRY.perHour).fill("invalid:login_id_taken"), "blocked:flood"]);
    expect(reasons(fakeOut)).toEqual(reasons(out));
    // 막힌 뒤에는 맞는 값의 신청도 안 받아요 · 계정 0
    const fresh = { ...taken, login_id: "zzsec1new", nickname: "새사람" };
    expect((await new Browser(ip).call("join_apply", fresh)).body).toEqual({ ok: false, error: "blocked", reason: "flood" });
    expect(await fake("join_apply", fresh)).toEqual({ ok: false, error: "blocked", reason: "flood" });
    expect((await sql`select count(*)::int as n from app.members where login_id = 'zzsec1new'`)[0]!.n).toBe(0);
    // 다른 곳은 자기 횟수로 — 됨
    expect((await new Browser().call("join_apply", fresh)).body).toEqual({ ok: true, data: { status: "pending" } });
    // 넉넉한 숫자여야 해요: 된 신청의 한도(JOIN_FLOOD)가 먼저 닿아요
    expect(JOIN_TRY.perHour).toBeGreaterThan(JOIN_FLOOD.perHour * 3);
  },

  /** 27 문서 2장 나 — 휴지통의 딸린 줄(댓글 · 메모 낱장)은 그 글을 읽을 수 있을 때만 앞머리 */
  "J2-b": async () => {
    const at = "2026-12-01T00:00:00.000Z";
    // 준비: 멤버 1의 비밀번호 글에 달린 주인의 댓글(시험 자료 c-6)을 표식 낱말로 바꿔 지우고, 비밀번호 메모 타래에 낱장을 하나 더해 지워요
    await sql`update app.comments set body = ${SECRET_COMMENT}, deleted_at = ${at}, deleted_by = ${PERSON_ID.owner!} where id = 'c-6'`;
    await sql`
      insert into app.memo_entries (id, post_id, author_id, body, photos, bg, created_at, updated_at, deleted_at, deleted_by)
      values ('e-sec1', 'p-memo-pw', ${PERSON_ID.member1!}, ${sql.json(blocks(SECRET_ENTRY))}, '[]'::jsonb, null, ${at}, ${at}, ${at}, ${PERSON_ID.member1!})`;
    const seedFake = () =>
      mutate((db) => {
        Object.assign(db.comments.find((c) => c.id === "c-6")!, { body: SECRET_COMMENT, deleted_at: at, deleted_by: PERSON_ID.owner });
        db.memo_entries.push({ id: "e-sec1", post_id: "p-memo-pw", author_id: PERSON_ID.member1, body: blocks(SECRET_ENTRY) as never, photos: [], bg: null, created_at: at, updated_at: at, deleted_at: at, deleted_by: PERSON_ID.member1 });
      });
    seedFake();
    const rowsOf = (r: R) => new Map((r.data as { id: string; kind: string; label: string }[]).map((x) => [x.id, x]));

    // 못 여는 공동 작성자(스위치 다 켬): 줄은 보이되 이름 칸은 종류 이름뿐 — 응답 어디에도 내용 0
    const co = await as("co", "all");
    const locked = await sameTrash(co);
    expect(rowsOf(locked).get("c-6")).toMatchObject({ kind: "comment", label: "댓글" });
    expect(rowsOf(locked).get("e-sec1")).toMatchObject({ kind: "memo_entry", label: "메모" });
    for (const word of ["CANARY-9911", "CANARY-9912", "앞머리"]) expect(text(locked), `공동 작성자의 휴지통에 ${word}`).not.toContain(word);
    // 비밀번호를 풀면 그 글의 딸린 줄만 앞머리가 보여요
    await sameAnswer(co, "post_unlock", ["p-일기-pw", FAKE_POST_PASSWORD], { ok: true, data: { id: "p-일기-pw" } });
    const half = await sameTrash(co);
    expect(rowsOf(half).get("c-6")!.label).toBe(SECRET_COMMENT.slice(0, 30));
    expect(rowsOf(half).get("e-sec1")!.label).toBe("메모");
    expect(text(half)).not.toContain("CANARY-9912");

    // 쓴 사람(자기가 지운 낱장) · 주인에게는 앞머리가 그대로
    const author = await as("member1");
    const mine = await sameTrash(author);
    expect(rowsOf(mine).get("e-sec1")!.label).toBe(SECRET_ENTRY.slice(0, 30));
    expect(rowsOf(mine).has("c-6"), "멤버에게 남이 지운 것은 없음").toBe(false);
    const owner = await as("owner");
    const all = await sameTrash(owner);
    expect(rowsOf(all).get("c-6")!.label).toBe(SECRET_COMMENT.slice(0, 30));
    expect(rowsOf(all).get("e-sec1")!.label).toBe(SECRET_ENTRY.slice(0, 30));

    // 자기가 지웠어도 지금 못 여는 글이면(비밀번호가 바뀜 · 통과표가 끝남) 종류 이름뿐
    await sql`update app.comments set deleted_by = ${PERSON_ID.co!} where id = 'c-6'`;
    mutate((db) => {
      db.comments.find((c) => c.id === "c-6")!.deleted_by = PERSON_ID.co;
    });
    const fresh = await as("co", "except:trash"); // 새 브라우저(통과표 없음) · 휴지통을 안 맡아도 내가 지운 것은 보여요
    const own = await sameTrash(fresh);
    expect(rowsOf(own).get("c-6")).toMatchObject({ kind: "comment", label: "댓글" });
    expect(text(own)).not.toContain("CANARY-9911");
  },
};

describe("정답지 — SEC1 줄(V1 보안 점검 1차 · 서버 문 · 가짜 문)", () => {
  const lines = SHEET.filter((l) => l.since === "SEC1");

  it("SEC1에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });

  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!(), 120_000);
});
