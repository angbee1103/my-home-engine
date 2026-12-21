import { beforeEach, describe, expect, it } from "vitest";
import * as door from "@/lib/data/fake";
import { BOARDS, CANARY, PEOPLE, buildSeed } from "@/lib/data/fake/seed";
import { SEED_SESSION } from "@/lib/data/fake/seedSessions";
import { _resetAllForTests, clearPasses, getDb, setSession, writeRaw } from "@/lib/data/fake/store";
import { LOCAL_KEYS } from "@/lib/config/keys";
import { SESSION_LIMITS } from "@/lib/config/limits";
import { checkSession, playMinutes, readSession } from "@/lib/data/trpg";
import type { ListRow, PostItem, Result } from "@/lib/data/types";
import { hm, hmK, dEn } from "@/lib/text/session";

/**
 * F13 — TRPG 세션 카드형의 가짜 문: 세션 모양(D5 7-7) · 목록(룰 거르기 · 플레이 시간 · 처음 플레이한 날 정렬 · 머리 값) ·
 * 등록(session_create) · 편집(session_update — 쓴 사람만) · 백업 로그 표시(has_log)는 이 문이 안 바꿈 ·
 * 세션카드 그림은 "이 글의 것 또는 내가 올린 것"만(X1-15) · 주소는 https만.
 * D4 4-7 · D7 E3 · E4 · G · S17의 "화면 쪽" 절반이에요(서버 쪽은 백엔드 때 같은 줄로).
 */

type Who = "guest" | keyof typeof PEOPLE;
function as(who: Who) {
  setSession({ id: who === "guest" ? null : PEOPLE[who], keepLogin: false });
  clearPasses();
}
const ok = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`실패: ${JSON.stringify(r)}`);
  return r.data;
};
const isOpen = (r: ListRow): r is PostItem => !("lock" in r);
const S = BOARDS.session;
const FOG = SEED_SESSION.extras[0]; // 밤송이 · 전체 공개 · 로그 있음
const sessionOf = (id: string) => readSession(getDb().posts.find((p) => p.id === id)!.data);

const good = (over: Record<string, unknown> = {}) => ({
  title: "시험 세션",
  vis: "all",
  tags: ["공포"],
  session: { v: 1, rule: "CoC 7th", card: { img: null, ar: 0.75 }, spoiler: false, dates: [{ d: "2026-11-20", min: 150 }], who: ["PC 하나"], room: { name: "티알방", url: "https://example.com/room" }, threads: [{ n: "타래", u: "https://example.com/t/1" }], memo: "메모", ...over },
});

function pngBytes(w: number, h: number): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
async function uploadPng(w = 600, h = 900) {
  const bytes = pngBytes(w, h);
  const t = ok(await door.upload_begin({ name: "카드.png", type: "image/png", bytes: bytes.length }));
  ok(await door.put_file(t.put_url, new Blob([bytes as BlobPart], { type: "image/png" })));
  return ok(await door.upload_finish(t.upload_id));
}

beforeEach(() => {
  _resetAllForTests();
  as("guest");
});

describe("세션 모양 (D5 7-7 · 15장 E)", () => {
  it("처음 모습: 세션마다 그림(원본 비율) · 날짜별 시간 · 참여자 · 링크 · 로그 표시 · 게시판 보기 방식 = 아카이브 그리드", () => {
    const s = sessionOf(FOG);
    expect(s.card.img).toEqual({ file: expect.stringMatching(/^f-session-/) });
    expect(s.card.ar).toBeGreaterThan(0);
    expect(s.dates.length).toBe(2);
    expect(playMinutes(s)).toBe(190 + 142);
    expect(s.room.url.startsWith("https://")).toBe(true);
    expect(s.has_log).toBe(true);
    expect(getDb().boards.find((b) => b.id === S)!.list_theme).toBe("grid");
    // 숨긴 세션의 메모에는 표식 낱말이 그대로 남아요(못 읽는 사람에게 새면 훑기 시험이 잡아요)
    expect(sessionOf("p-세션-member").memo).toContain(CANARY);
  });

  it("너그럽게 읽기: 틀린 날짜 · http 주소 · javascript 주소 · 이상한 비율은 빼거나 처음 값", () => {
    const s = readSession({ dates: [{ d: "2026-02-30", min: 10 }, { d: "2026-01-02", min: 9999 }], room: { url: "http://x.com" }, threads: [{ n: "a", u: "javascript:alert(1)" }, { n: "b", u: "https://ok.example" }], card: { ar: 99 } });
    expect(s.dates).toEqual([{ d: "2026-01-02", min: SESSION_LIMITS.dayMin }]);
    expect(s.room.url).toBe("");
    expect(s.threads).toEqual([{ n: "b", u: "https://ok.example/" }]);
    expect(s.card.ar).toBeLessThanOrEqual(4);
  });

  it("엄하게 보기: 날짜 하나 이상 · 1분 이상 · https만 · 칸 수 끝", () => {
    expect(checkSession({ ...good().session, dates: [] }).ok).toBe(false);
    expect(checkSession({ ...good().session, dates: [{ d: "2026-01-01", min: 0 }] }).ok).toBe(false);
    expect(checkSession({ ...good().session, room: { name: "", url: "http://x.com" } }).ok).toBe(false);
    expect(checkSession({ ...good().session, threads: [{ n: "", u: "javascript:alert(1)" }] }).ok).toBe(false);
    expect(checkSession({ ...good().session, who: Array.from({ length: SESSION_LIMITS.who + 1 }, (_, i) => `PC ${i}`) }).ok).toBe(false);
    expect(checkSession({ ...good().session, memo: "가".repeat(SESSION_LIMITS.memo + 1) }).ok).toBe(false);
    const c = checkSession({ ...good().session, threads: [{ n: "", u: "  " }, { n: "x", u: "https://a.example" }] });
    expect(c.ok && c.value.threads).toEqual([{ n: "x", u: "https://a.example/" }]); // 주소가 빈 줄은 빠져요
  });

  it("시간 · 날짜 글: 5:32 · 5시간 32분 · 40분 · 0분 · MAR 14, 26", () => {
    expect(hm(332)).toBe("5:32");
    expect(hmK(332)).toBe("5시간 32분");
    expect(hmK(40)).toBe("40분");
    expect(hmK(180)).toBe("3시간");
    expect(hmK(0)).toBe("0분");
    expect(dEn("2026-03-14")).toBe("MAR 14, 26");
  });
});

describe("목록 — 룰 · 플레이 시간 · 정렬 (시안 9-1 · D4 3-10)", () => {
  it("손님: 잠금 줄 칸만 · 머리 값(룰 · 태그 시간)은 읽을 수 있는 세션에서만 · 표식 낱말 없음", async () => {
    const r = ok(await door.list_posts(S, { all: true }));
    const locks = r.rows.filter((x) => !isOpen(x));
    expect(locks.length).toBeGreaterThan(0);
    for (const l of locks) expect(Object.keys(l).sort()).toEqual(l.vis === "password" ? ["created_at", "id", "lock", "title", "vis"] : ["id", "lock", "vis"]);
    expect(JSON.stringify(r)).not.toContain(CANARY);
    const opened = r.rows.filter(isOpen);
    expect(r.session!.all_min).toBe(opened.reduce((a, p) => a + playMinutes(p.data), 0));
    expect(r.session!.max_min).toBe(Math.max(...opened.map((p) => playMinutes(p.data))));
    expect(r.session!.rules.reduce((a, x) => a + x.count, 0)).toBe(opened.filter((p) => readSession(p.data).rule).length);
  });

  it("룰로 거르면 그 룰의 세션만 · 잠금 줄은 빠져요", async () => {
    const r = ok(await door.list_posts(S, { all: true, rule: "CoC 7th" }));
    expect(r.rows.length).toBeGreaterThan(0);
    expect(r.rows.every((x) => isOpen(x) && readSession(x.data).rule === "CoC 7th")).toBe(true);
    const none = ok(await door.list_posts(S, { all: true, rule: "없는 룰" }));
    expect(none.rows).toEqual([]);
  });

  it("최신순 · 오래된 순은 처음 플레이한 날(읽을 수 있는 세션) · 플레이 시간순은 긴 세션이 앞 · 잠금 줄은 맨 뒤", async () => {
    const firsts = (rows: ListRow[]) => rows.filter(isOpen).map((p) => readSession(p.data).dates[0]!.d);
    const nw = ok(await door.list_posts(S, { all: true, sort: "new" }));
    expect(firsts(nw.rows)).toEqual([...firsts(nw.rows)].sort().reverse());
    const old = ok(await door.list_posts(S, { all: true, sort: "old" }));
    expect(firsts(old.rows)).toEqual([...firsts(old.rows)].sort());
    const play = ok(await door.list_posts(S, { all: true, sort: "play" }));
    const mins = play.rows.filter(isOpen).map((p) => playMinutes(p.data));
    expect(mins).toEqual([...mins].sort((a, b) => b - a));
    const firstLock = play.rows.findIndex((x) => !isOpen(x));
    expect(play.rows.slice(firstLock).every((x) => !isOpen(x))).toBe(true);
  });

  it("검색은 시나리오 · 룰 · 참여자 · 태그(메모는 안 찾음)", async () => {
    expect(ok(await door.list_posts(S, { all: true, q: "안개" })).rows.some((x) => x.id === FOG)).toBe(true);
    expect(ok(await door.list_posts(S, { all: true, q: "KPC 솔방울" })).rows.some((x) => x.id === FOG)).toBe(true);
    expect(ok(await door.list_posts(S, { all: true, q: "등대지기" })).rows.some((x) => x.id === FOG)).toBe(false);
  });
});

describe("등록 · 편집 (D4 4-7 · D2 4-2 · D7 E3 · E4 · X1-15)", () => {
  it("멤버가 올리면 쓴 사람 · 때는 문이 정해요 · 로그 표시는 늘 꺼진 채(화면이 보내도 안 받음)", async () => {
    as("member2");
    const { id } = ok(await door.session_create(S, { ...good(), session: { ...good().session, has_log: true } }));
    const p = getDb().posts.find((x) => x.id === id)!;
    expect(p.author_id).toBe(PEOPLE.member2);
    expect(p.kind).toBe("session");
    expect(readSession(p.data).has_log).toBe(false);
    expect(p.search_text).toContain("PC 하나");
  });

  it("손님 · 승인 대기 · 세계 전용 멤버는 못 올려요 · 프로필 같은 다른 게시판 번호는 없음", async () => {
    for (const who of ["guest", "pending", "world"] as const) {
      as(who);
      expect((await door.session_create(S, good())).ok).toBe(false);
    }
    as("member1");
    expect((await door.session_create(BOARDS.card, good())).ok).toBe(false);
  });

  it("빈 제목 · 날짜 없음 · http 주소 · 짧은 비밀번호는 거절 · post_create로는 세션을 못 만들어요", async () => {
    as("member1");
    expect(await door.session_create(S, { ...good(), title: " " })).toMatchObject({ ok: false, error: "invalid", fields: ["title"] });
    expect(await door.session_create(S, { ...good(), session: { ...good().session, dates: [] } })).toMatchObject({ ok: false, fields: ["dates"] });
    expect(await door.session_create(S, { ...good(), session: { ...good().session, room: { name: "", url: "http://x.example" } } })).toMatchObject({ ok: false, fields: ["room"] });
    expect(await door.session_create(S, { ...good(), vis: "password", password: "1" })).toMatchObject({ ok: false, fields: ["password"] });
    expect((await door.post_create(S, { title: "글", vis: "all", body: "본문" })).ok).toBe(false);
  });

  it("세션카드 그림: 내가 올린 그림은 붙고 그 세션을 읽는 사람이 받음 · 남이 올린 그림은 거절", async () => {
    as("member2");
    const theirs = await uploadPng();
    as("member1");
    const mine = await uploadPng(1200, 600);
    expect((await door.session_create(S, { ...good(), session: { ...good().session, card: { img: theirs.ref, ar: 1 } } })).ok).toBe(false);
    const { id } = ok(await door.session_create(S, { ...good(), session: { ...good().session, card: { img: mine.ref, ar: 2 } } }));
    expect(sessionOf(id).card.ar).toBe(2);
    as("guest");
    expect((await door.file_url(mine.ref)).ok).toBe(true);
  });

  it("편집은 쓴 사람만 — 주인 · 공동 작성자 · 다른 멤버는 거절 · 못 읽는 세션은 없는 것처럼", async () => {
    for (const who of ["owner", "co", "member2", "guest"] as const) {
      as(who);
      expect((await door.session_update(FOG, { title: "바꿈" })).ok).toBe(false);
    }
    as("co");
    expect(await door.session_update("p-세션-private", { title: "바꿈" })).toMatchObject({ ok: false, error: "notfound" });
  });

  it("편집: 보내지 않은 칸은 그대로 · 로그 표시는 그대로 · 바꾸면 찾기 글도 같이", async () => {
    as("member1");
    const before = sessionOf(FOG);
    ok(await door.session_update(FOG, { title: "짙은 안개 부두" }));
    const p = getDb().posts.find((x) => x.id === FOG)!;
    expect(p.title).toBe("짙은 안개 부두");
    expect(readSession(p.data)).toEqual(before);
    ok(await door.session_update(FOG, { session: { ...good().session } }));
    expect(sessionOf(FOG).has_log).toBe(true);
    expect(getDb().posts.find((x) => x.id === FOG)!.search_text).toContain("PC 하나");
  });

  it("편집: 비밀번호 세션으로 바꾸면 비밀번호가 있어야 · 바꾸면 옛 통과표를 못 씀(X1-13)", async () => {
    as("member1");
    expect((await door.session_update(FOG, { vis: "password" })).ok).toBe(false);
    ok(await door.session_update(FOG, { vis: "password", password: "abcd1234" }));
    as("member2");
    expect(await door.get_post(FOG)).toMatchObject({ ok: false, error: "locked" });
    ok(await door.post_unlock(FOG, "abcd1234"));
    expect((await door.get_post(FOG)).ok).toBe(true);
    as("member1");
    ok(await door.session_update(FOG, { vis: "password", password: "zzzz9999" }));
    as("member2");
    // 통과표가 남아 있어도 판이 올라가 다시 잠겨요
    expect((await door.get_post(FOG)).ok).toBe(false);
  });

  it("지우기 · 되돌리기: 주인은 멤버의 세션을 휴지통으로 · 되살리면 목록에 다시", async () => {
    as("owner");
    ok(await door.post_trash([FOG]));
    expect(ok(await door.list_posts(S, { all: true })).rows.some((x) => x.id === FOG)).toBe(false);
    ok(await door.trash_restore([FOG]));
    expect(ok(await door.list_posts(S, { all: true })).rows.some((x) => x.id === FOG)).toBe(true);
  });
});

describe("가짜 자료 모양 13 → 14 (직접 쓴 글 그대로)", () => {
  it("옛 세션 글(본문만)을 세션 모양으로 · 그림 · 세션 아홉 더 · 보기 방식 · 직접 쓴 세션은 그대로", () => {
    const old = JSON.parse(JSON.stringify(buildSeed())) as Record<string, unknown> & { v: number; posts: Record<string, unknown>[]; files: { id: string }[]; boards: Record<string, unknown>[] };
    old.v = 13;
    old.files = old.files.filter((f) => !f.id.startsWith("f-session-"));
    old.posts = old.posts.filter((p) => !String(p.id).startsWith("p-session-"));
    for (const p of old.posts) if (p.kind === "session") p.data = { v: 1, memo: `옛 본문 ${p.id}` };
    for (const b of old.boards) if (b.kind === "session") b.list_theme = null;
    old.posts.push({ ...old.posts.find((p) => p.kind === "session")!, id: "p-mine-session", title: "직접 쓴 세션", data: { v: 1, memo: "내 글" } });
    writeRaw("local", LOCAL_KEYS.fakeDb.name, JSON.stringify(old));
    const d = getDb();
    expect(d.v).toBe(31);
    expect(readSession(d.posts.find((p) => p.id === "p-세션-all")!.data).memo).toBe("옛 본문 p-세션-all");
    expect(readSession(d.posts.find((p) => p.id === "p-세션-all")!.data).dates.length).toBe(1);
    expect(d.posts.some((p) => p.id === FOG)).toBe(true);
    expect(d.boards.find((b) => b.id === S)!.list_theme).toBe("grid");
    expect(d.posts.find((p) => p.id === "p-mine-session")!.data).toEqual({ v: 1, memo: "내 글" });
  });
});
