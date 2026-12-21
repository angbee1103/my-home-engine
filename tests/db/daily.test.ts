import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Sql } from "postgres";
import { ENGINE_VERSION } from "@/lib/config/keys";
import { NOTICE_MAX, TRASH_DAYS } from "@/lib/config/limits";
import { SAMPLE_NOTICE_FILE } from "@/lib/data/fake/notice";
import { runDaily as fakeRunDaily } from "@/lib/data/fake/notify";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import { readNoticeFile } from "@/lib/data/noticeFile";
import type { HealthRow, NoticeItem } from "@/lib/data/types";
import { cronResponse } from "@/lib/server/daily/cron";
import { claimDaily, runDaily, type DailyDeps } from "@/lib/server/daily/run";
import { _setNoticeFetchForTests, _setNoticeUrlForTests, fetchNoticeFile, refreshNotice } from "@/lib/server/notice";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests } from "@/lib/server/push/send";
import { robotsMeta, robotsTxt } from "@/lib/shell/robots";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B14(날마다 도는 일 · 버전 · 공지 · 공지 띠 · 연결 점검 · 검색 로봇 스위치)의 줄을 서버 문(api) · 가짜 문(fake) · 길(meta)에 해 봐요.
 *
 * - 날마다 도는 일은 DB를 지워요. 다른 시험 파일이 쓰는 시험 자료를 건드리지 않게 **지난 때(2020년)**를 "지금"으로 두고 돌려요 —
 *   그때보다 오래된 것은 이 파일이 만든 줄뿐이에요. 끝나면 이 파일이 만든 줄 · 날마다 도는 일의 자리를 처음 모습으로 돌려놔요.
 * - 기기 알림은 바깥으로 안 나가게 보내는 길을 바꿔 끼워요. 공지 파일도 바깥으로 안 나가게 읽는 길을 바꿔 끼워요.
 * - 줄마다 해 보는 일은 아래 PROBES에(표를 직접 읽는 Z41-rows는 inner.test.ts). B14에서 켠 줄이 여기 없으면 떨어져요.
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const ORIGIN = "https://home.test";
/** 시험의 "지금" — 2020-02-15 09:00(한국 시간) */
const T0 = new Date("2020-02-15T00:00:00Z");
const atKst = (day: string, hh: number) => new Date(`${day}T${String(hh).padStart(2, "0")}:00:00+09:00`);
const store: MemStore = memoryStore();
const deps = (now: Date, extra: Partial<DailyDeps> = {}): DailyDeps => ({ db: sql, store: () => store, origin: ORIGIN, now, log: () => {}, ...extra });

async function setDelegates(spec: Spec) {
  const d = delegatesOf(spec);
  await sql`update app.home_private set delegates = ${sql.json(d)}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...d };
  });
}
async function as(who: Person, spec: Spec = "all"): Promise<Browser> {
  await setDelegates(spec);
  const b = new Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as Exclude<Person, "guest" | "left">);
  fakeAs(who);
  return b;
}
async function both(b: Browser, name: string, ...args: unknown[]): Promise<[R, R]> {
  return [(await b.call(name, ...args)).body, await fake(name, ...args)];
}
/** 서버가 읽어 둔 공지 파일을 이 파일로(공지 파일을 읽어 온 것처럼) */
async function setNoticeCache(file: unknown) {
  await sql`update app.job_state set data = ${sql.json({ file, tried: true } as never)}, updated_at = now() where key = 'notice'`;
}
/** 공지 파일을 읽어 본 지 오래된 것으로(바로 다시 읽게) */
const staleNotice = () => sql`update app.job_state set updated_at = '2000-01-01' where key = 'notice'`;
async function resetDaily() {
  await sql`update app.job_state set day = null, ok_at = null, running_until = null, fails = '[]'::jsonb, data = '{}'::jsonb where key = 'daily'`;
}
const notesOf = async (who: Person, kind?: string) =>
  (await sql`select * from app.notifications where to_id = ${PERSON_ID[who]} ${kind ? sql`and kind = ${kind}` : sql``} order by created_at`) as unknown as Record<string, unknown>[];

/** 지운 지 오래된 글 하나(시험 자료의 글을 베껴서 · 사진 한 장 + 저장소에 갈래 셋) */
async function oldTrashedPost(id: string, deletedAt: Date): Promise<{ post: string; file: string; keys: string[] }> {
  const cols = ((await sql`select column_name from information_schema.columns where table_schema = 'app' and table_name = 'posts' and is_generated = 'NEVER' and column_default is distinct from 'gen'`) as unknown as { column_name: string }[]).map((c) => c.column_name);
  const [src] = (await sql`select * from app.posts where id = 'p-일기-all'`) as unknown as Record<string, unknown>[];
  const row: Record<string, unknown> = Object.fromEntries(cols.map((c) => [c, src![c]]));
  row.id = id;
  row.deleted_at = deletedAt;
  row.deleted_by = PERSON_ID.member1;
  await sql`insert into app.posts ${sql(row as never, ...cols)}`;
  const file = `${id}-f`;
  await sql`insert into app.files (id, owner_id, state, post_id, type, bytes, variants, created_at) values (${file}, ${PERSON_ID.member1}, 'post', ${id}, 'image/png', 10, '{orig,view,thumb}', ${deletedAt}::timestamptz)`;
  const keys = [`f/${file}/orig.png`, `f/${file}/view.webp`, `f/${file}/thumb.webp`];
  for (const k of keys) await store.put("priv", k, new Uint8Array([1, 2, 3]), { type: "image/png" });
  return { post: id, file, keys };
}
const hasObj = (bucket: "priv" | "pub", key: string) => store.objects.has(`${bucket}/${key}`);
const ageObj = (bucket: "priv" | "pub", key: string, at: Date) => {
  const o = store.objects.get(`${bucket}/${key}`);
  if (o) o.at = at;
};

let snap: Snap;
const NASTY = {
  latest: "9.9.9",
  extra: "<script>alert(1)</script>",
  items: [
    { id: "n-bad", tag: "sec", date: "2026-12-01", title: `9.9.9 · <a href="https://evil.invalid">눌러요</a>${"가".repeat(200)}`, body: `<script>steal()</script>\u0007https://evil.invalid ${"나".repeat(400)}`, href: "https://evil.invalid", onclick: "x()" },
    { id: "n-bad", tag: "info", date: "2026-11-30", title: "같은 번호 두 번째 — 버려요", body: "" },
    { id: "", tag: "info", date: "2026-11-29", title: "번호 없음 — 버려요", body: "" },
    { tag: "info", title: 7 },
  ],
};

beforeAll(async () => {
  snap = await snapshotDb(sql);
  _setPushTransportForTests(async () => ({ status: 201 }));
});
beforeEach(() => {
  _resetAllForTests();
  // 가짜 문의 "종 모양을 열 때 날마다 도는 일 흉내"는 오늘 이미 돈 것으로(서버 문과 같은 처음 모습)
  mutate((db) => {
    db.job_state.daily_on = new Date().toISOString().slice(0, 10);
  });
});
afterEach(async () => {
  _setNoticeUrlForTests(undefined);
  _setNoticeFetchForTests(null);
  await restoreDb(sql, snap);
  await setDelegates("all");
  await sql`delete from app.notice_reads`;
  await sql`delete from app.notifications where created_at < '2021-01-01'`;
  await sql`delete from app.posts where id like 't-b14-%'`;
  await sql`delete from app.files where id like 't-b14-%'`;
  await sql`update app.job_state set data = '{}'::jsonb, fails = '[]'::jsonb, ok_at = null, updated_at = '2000-01-01' where key = 'notice'`;
  await resetDaily();
  await sql`update app.home_public set search_open = false`;
  await sql`delete from app.auto_backups`; // 날마다 도는 일의 주마다 자동 백업(B15)
});
afterAll(async () => {
  _setPushTransportForTests(null);
  await sql.end();
});

/* ── 정답지 줄마다 해 보는 일 ─────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  // 스위치를 다 끈 공동 작성자: 버전 · 공지 · 공지 읽음 · 연결 점검은 돼요 · 멤버 · 손님 쪽은 거절(두 문이 같은 답)
  "I2-b": async () => {
    await setNoticeCache(SAMPLE_NOTICE_FILE);
    const co = await as("co", "none");
    for (const [name, args] of [["version_info", []], ["notice_list", []], ["health_check", []], ["notice_read", [["n-2"]]]] as const) {
      const [s, f] = await both(co, name, ...args);
      expect(s.ok, `서버 ${name}`).toBe(true);
      expect(f.ok, `가짜 ${name}`).toBe(true);
    }
    for (const who of ["guest", "pending", "rejected", "world_only", "member1"] as const) {
      const b = await as(who, "none");
      for (const [name, args] of [["version_info", []], ["notice_list", []], ["health_check", []], ["notice_read", ["all"]]] as const) {
        const [s, f] = await both(b, name, ...args);
        expect(s, `서버 ${who} ${name}`).toEqual(DENY);
        expect(f, `가짜 ${who} ${name}`).toEqual(DENY);
      }
    }
    expect((await sql`select * from app.notice_reads where member_id <> ${PERSON_ID.co}`).length, "거절된 사람의 읽음 0").toBe(0);
  },
  // 연결 점검 = 주인 · 공동 작성자만 · 답에 주소 · 열쇠 · 통 이름 · 비밀 값 0
  "I2-b-check": async () => {
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "member2"] as const) {
      const [s, f] = await both(await as(who), "health_check");
      expect(s, `서버 ${who}`).toEqual(DENY);
      expect(f, `가짜 ${who}`).toEqual(DENY);
    }
    for (const who of ["owner", "co"] as const) {
      const s = (await (await as(who)).call("health_check")).body;
      expect(s.ok).toBe(true);
      const text = JSON.stringify(s);
      expect(text).not.toMatch(/postgres|:\/\/|mem-pub|mem-priv|store\.test|secret|password|Error|app\./i);
      for (const r of (s as unknown as { data: HealthRow[] }).data) expect(Object.keys(r).every((k) => ["key", "state", "n", "used", "limit", "fake", "why", "fails"].includes(k)), `${who} ${r.key}`).toBe(true);
    }
  },
  // 띠 = 주인만 — 그 밖에는 늘 빈 목록(공동 작성자 포함) · 주인은 안 읽은 보안 공지만 · 읽으면 사라짐
  I6: async () => {
    await setNoticeCache(SAMPLE_NOTICE_FILE);
    const sample = readNoticeFile(SAMPLE_NOTICE_FILE);
    const words = sample.items.flatMap((n) => [n.title, n.body]);
    for (const who of ["guest", "pending", "rejected", "world_only", "member1", "co"] as const) {
      const b = await as(who);
      const [s, f] = await both(b, "notice_band");
      expect(s, `서버 ${who}`).toEqual({ ok: true, data: [] });
      expect(f, `가짜 ${who}`).toEqual({ ok: true, data: [] });
      for (const w of words) expect(JSON.stringify(s)).not.toContain(w);
    }
    const o = await as("owner");
    const [s, f] = await both(o, "notice_band");
    expect(s, "주인 — 두 문이 같은 답").toEqual(f);
    const band = (s as { data: NoticeItem[] }).data;
    expect(band.map((n) => n.id)).toEqual(["n-3"]);
    expect(band.every((n) => n.tag === "sec" && !n.read)).toBe(true);
    await both(o, "notice_read", ["n-3"]);
    const [s2, f2] = await both(o, "notice_band");
    expect(s2).toEqual({ ok: true, data: [] });
    expect(f2).toEqual({ ok: true, data: [] });
  },
  // TRASH_DAYS가 지난 휴지통 정리: 줄 · 사진 갈래 셋이 DB에도 저장소에도 없음 · 안 지난 것은 그대로
  J5: async () => {
    const old = await oldTrashedPost("t-b14-old", new Date(T0.getTime() - (TRASH_DAYS + 2) * 86_400_000));
    const fresh = await oldTrashedPost("t-b14-new", new Date(T0.getTime() - 5 * 86_400_000));
    const r = await runDaily(deps(T0), "cron");
    expect(r.ran).toBe(true);
    expect(r.fails).toEqual([]);
    expect((r.counts.trash as { purged: number }).purged).toBe(1);
    expect((await sql`select id from app.posts where id = ${old.post}`).length).toBe(0);
    expect((await sql`select id from app.files where id = ${old.file}`).length).toBe(0);
    for (const k of old.keys) expect(hasObj("priv", k), `저장소에서도 없음 ${k}`).toBe(false);
    expect((await sql`select id from app.posts where id = ${fresh.post}`).length, "5일 전에 지운 글은 그대로").toBe(1);
    for (const k of fresh.keys) expect(hasObj("priv", k)).toBe(true);
    // 시험 자료의 휴지통(2026년에 지운 것)은 그대로
    expect((await sql`select count(*)::int as n from app.posts where deleted_at is not null and id not like 't-b14-%'`)[0]!.n).toBeGreaterThan(0);
  },
  // 비밀 값 없이 · 틀린 값으로 부름 — 401 · 몸은 낱말 하나 · 정리를 시키지 못함
  S1: async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "s1-cron-secret-for-tests-only-32ch";
    const bg: Promise<unknown>[] = [];
    try {
      const old = await oldTrashedPost("t-b14-s1", new Date(T0.getTime() - (TRASH_DAYS + 2) * 86_400_000));
      // 03시(한국 시간) — 예비 길이 시작하지 않는 때 · 오늘 아직 안 돌았음
      const night = atKst("2020-02-15", 3);
      for (const auth of [null, "Bearer wrong-secret-wrong-secret", "Basic s1-cron-secret-for-tests-only-32ch", "s1-cron-secret-for-tests-only-32ch"]) {
        const req = new Request("http://home.test/api/cron/daily", { headers: { host: "home.test", ...(auth ? { authorization: auth } : {}) } });
        const res = await cronResponse(req, { db: () => sql, store: () => store, now: night, background: (w) => void bg.push(w) });
        expect(res.status, `${auth}`).toBe(401);
        expect(await res.json()).toEqual({ error: "unauthorized" });
        expect(res.headers.get("cache-control")).toContain("no-store");
      }
      await Promise.all(bg);
      expect((await sql`select day from app.job_state where key = 'daily'`)[0]!.day, "아무것도 안 돎").toBeNull();
      expect((await sql`select id from app.posts where id = ${old.post}`).length, "휴지통 그대로").toBe(1);
      // 같은 길에 맞는 값이면 돌아요(시각과 상관없이)
      const ok = await cronResponse(new Request("http://home.test/api/cron/daily", { headers: { host: "home.test", authorization: "Bearer s1-cron-secret-for-tests-only-32ch" } }), { db: () => sql, store: () => store, now: night, background: (w) => void bg.push(w) });
      expect(ok.status).toBe(200);
      expect(await ok.json()).toEqual({ ok: true, ran: true });
      expect((await sql`select id from app.posts where id = ${old.post}`).length).toBe(0);
      // 비밀 값이 짧으면 없는 것과 같아요
      process.env.CRON_SECRET = "short";
      const short = await cronResponse(new Request("http://home.test/api/cron/daily", { headers: { host: "home.test", authorization: "Bearer short" } }), { db: () => sql, store: () => store, now: night, background: (w) => void bg.push(w) });
      expect(short.status).toBe(401);
      await Promise.all(bg);
    } finally {
      if (prev === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = prev;
    }
  },
  // 링크 · 스크립트 · 모양 밖의 칸을 넣은 공지 파일 — 글자로만 · 넘기는 답 · 너무 큰 파일 · http 주소는 안 읽음
  S13: async () => {
    _setNoticeUrlForTests("https://notice.test/notice.json");
    let body = JSON.stringify(NASTY);
    let status = 200;
    let headers: Record<string, string> = { "content-type": "application/json" };
    const seen: RequestInit[] = [];
    _setNoticeFetchForTests(async (_u, init) => {
      seen.push(init);
      return new Response(body, { status, headers });
    });
    await staleNotice();
    expect(await refreshNotice(sql, new Date(), true)).toBe("fresh");
    expect(seen[0]!.redirect, "넘기는 답을 따라가지 않아요").toBe("error");
    expect(seen[0]!.credentials).toBe("omit");
    expect(JSON.stringify(seen[0]!.headers ?? {}), "보내는 것 없음(쿠키 · 홈 주소)").not.toMatch(/cookie|home\.test|origin/i);
    for (const who of ["owner", "co"] as const) {
      const b = await as(who);
      const s = (await b.call("notice_list")).body as { ok: boolean; data: NoticeItem[] };
      expect(s.ok).toBe(true);
      expect(s.data.map((n) => n.id), `${who} 번호 있는 첫 줄만`).toEqual(["n-bad"]);
      const n = s.data[0]!;
      expect(Object.keys(n).sort().join(), "칸은 다섯 + 읽음뿐").toBe("body,date,id,read,tag,title");
      expect([...n.title].length).toBe(NOTICE_MAX.title);
      expect([...n.body].length).toBe(NOTICE_MAX.body);
      expect(n.body).not.toMatch(/[\u0000-\u001f]/);
      // 파일의 모양 밖 칸(href · onclick · extra)은 답에 없어요 — 글 속의 <a href…> · <script>는 그대로 글자예요(화면이 글자로 그려요)
      expect(JSON.stringify(s)).not.toMatch(/"(href|onclick|extra)":/);
      expect(n.title).toContain("<a href=");
      // 가짜 문도 같은 칸(같은 읽는 함수)
      const f = (await fake("notice_list")) as unknown as { data: NoticeItem[] };
      expect(Object.keys(f.data[0]!).sort().join()).toBe("body,date,id,read,tag,title");
      const v = (await b.call("version_info")).body as { data: { latest: string | null } };
      expect(v.data.latest, "9.9.9 > 지금 버전").toBe("9.9.9");
    }
    // 못 읽으면 지난 것 그대로: 넘기는 답 · 너무 큼 · 모양이 틀림 · 끊김
    const before = (await sql`select data from app.job_state where key = 'notice'`)[0]!.data;
    for (const bad of [
      () => ((status = 302), (headers = { location: "https://evil.invalid" }), (body = "")),
      () => ((status = 200), (headers = { "content-type": "application/json" }), (body = `{"items":[${'{"id":"x","title":"y"},'.repeat(5000)}{}]}`)),
      () => ((status = 200), (body = "<html>not json</html>")),
      () => ((status = 200), (body = "[1,2,3]")),
    ]) {
      bad();
      await staleNotice();
      expect(await refreshNotice(sql, new Date(), true)).toBe("kept");
      expect((await sql`select data from app.job_state where key = 'notice'`)[0]!.data).toEqual(before);
    }
    // https가 아닌 주소 · 주소가 없으면 읽지 않아요
    expect(await fetchNoticeFile("ftp://notice.test/x")).toBeNull();
    _setNoticeUrlForTests(null);
    await staleNotice();
    expect(await refreshNotice(sql, new Date(), true)).toBe("none");
  },
  // 같은 순간의 예약 · 예비 길 — 한 번만
  S19: async () => {
    const at = atKst("2020-02-15", 9);
    const runs = await Promise.all([runDaily(deps(at), "cron"), runDaily(deps(at), "fallback"), runDaily(deps(at), "fallback"), runDaily(deps(at), "cron")]);
    expect(runs.filter((r) => r.ran).length).toBe(1);
    const once = await notesOf("owner", "usage_check");
    expect(once.length, "달마다 알림도 한 번").toBe(1);
    // 오늘 이미 돌았으면 둘 다 아무것도 안 함
    expect((await runDaily(deps(new Date(at.getTime() + 3600_000)), "cron")).ran).toBe(false);
    expect((await runDaily(deps(new Date(at.getTime() + 3600_000)), "fallback")).ran).toBe(false);
    // 잠금이 남아 있어도(도중에 멈춘 실행) lockMinutes 뒤에는 다음 날 실행이 잡아요
    await sql`update app.job_state set running_until = ${new Date(at.getTime() + 86_400_000 + 60_000)}::timestamptz where key = 'daily'`;
    expect(await claimDaily(sql, new Date(at.getTime() + 86_400_000), "cron")).toBe(false);
    expect(await claimDaily(sql, new Date(at.getTime() + 86_400_000 + 120_000), "cron")).toBe(true);
  },
  // 공지 읽음은 사람마다 · 지금 파일에 없는 번호는 값이 틀림 · 멤버는 거절(두 문)
  Z41: async () => {
    await setNoticeCache(SAMPLE_NOTICE_FILE);
    const o = await as("owner");
    const [s, f] = await both(o, "notice_read", "all");
    expect(s).toEqual({ ok: true, data: { count: 3 } });
    expect(f).toEqual(s);
    const co = await as("co");
    const [cs, cf] = await both(co, "notice_list");
    expect((cs as { data: NoticeItem[] }).data.every((n) => !n.read), "주인이 읽어도 공동 작성자는 안 읽음 그대로").toBe(true);
    expect(cs).toEqual(cf);
    for (const bad of [["없는 공지"], [], "n-1", [1], ["n-1", "없는 공지"]]) {
      const [bs, bf] = await both(co, "notice_read", bad);
      expect(bs, `서버 ${JSON.stringify(bad)}`).toEqual({ ok: false, error: "invalid", fields: ["ids"] });
      expect(bf, `가짜 ${JSON.stringify(bad)}`).toEqual({ ok: false, error: "invalid", fields: ["ids"] });
    }
    expect((await sql`select * from app.notice_reads where member_id = ${PERSON_ID.co}`).length).toBe(0);
    const m = await as("member1");
    expect((await m.call("notice_read", ["n-1"])).body).toEqual(DENY);
  },
  // 검색 로봇 스위치 = 홈 정보를 고칠 수 있는 사람만 · 처음 값 막음 · 바꾸면 관리 기록
  Z42: async () => {
    for (const who of ["co", "member1", "guest"] as const) {
      const b = await as(who, "except:info");
      const [s, f] = await both(b, "home_update", { search_open: true });
      expect(s, `서버 ${who}`).toEqual(DENY);
      expect(f, `가짜 ${who}`).toEqual(DENY);
    }
    expect((await sql`select search_open from app.home_public`)[0]!.search_open, "처음 값 막음").toBe(false);
    const g = await as("guest");
    const home0 = (await g.call("get_home")).body as { data: { search_open: boolean } };
    expect(home0.data.search_open).toBe(false);
    expect(robotsTxt(false)).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    expect(robotsMeta(false)).toEqual({ index: false, follow: false });
    const auditBefore = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const co = await as("co", "only:info");
    const [s, f] = await both(co, "home_update", { search_open: true });
    expect(s.ok && f.ok).toBe(true);
    expect((s as { data: { search_open: boolean } }).data.search_open).toBe(true);
    expect((f as { data: { search_open: boolean } }).data.search_open).toBe(true);
    const audit = await sql`select action, meta, actor_id from app.audit_log where id > ${auditBefore}`;
    expect(audit.map((a) => [a.action, a.meta, a.actor_id])).toEqual([["home.search", { open: true }, PERSON_ID.co]]);
    expect(getDb().audit_log.at(-1)).toMatchObject({ action: "home.search", meta: { open: true } });
    // 같은 값으로 다시 저장하면 기록 0 · 값이 틀리면 거절
    await co.call("home_update", { search_open: true });
    expect((await sql`select count(*)::int as n from app.audit_log where id > ${auditBefore}`)[0]!.n).toBe(1);
    const [bs, bf] = await both(co, "home_update", { search_open: "yes" });
    expect(bs).toEqual({ ok: false, error: "invalid", fields: ["search_open"] });
    expect(bf).toEqual(bs);
    // 켜도 제어판 · 로그인 · 서버 길은 막음
    const open = robotsTxt(true);
    expect(open.rules).toMatchObject({ allow: "/", disallow: expect.arrayContaining(["/admin", "/api/", "/login", "/join", "/reset", "/dev"]) });
    expect(robotsMeta(true)).toEqual({ index: true, follow: true });
  },
  // 날마다 도는 파일 정리 — 떠도는 파일 · 안 쓰는 꾸밈 그림만 · 쓰는 것과 방금 만든 것은 그대로 · 끝난 것만 지움
  Z43: async () => {
    const old = new Date("2020-01-01T00:00:00Z");
    // 저장소: 줄이 없는 글 사진 · 통이 틀린 파일 · 오래된 시험 쪽지 · 방금 만든 떠도는 파일 · 시험 자료의 진짜 파일(줄 있음) · 자동 백업 자리
    const [seedFile] = await sql`select id, state, type from app.files where state = 'post' limit 1`;
    const keep = [`f/${seedFile!.id as string}/orig.${(seedFile!.type as string).split("/")[1]}`, "auto-backup/weekly/2020-01-01-x.zip"];
    const drop = ["f/t-b14-ghost/orig.png", "f/t-b14-ghost/view.webp", "probe/abc"];
    for (const k of [...keep, ...drop]) {
      await store.put("priv", k, new Uint8Array([1]), { type: "image/png" });
      ageObj("priv", k, old);
    }
    await store.put("pub", `d/${seedFile!.id as string}/view.webp`, new Uint8Array([1]), { type: "image/webp" }); // 꾸밈이 아닌 파일이 공개 통에 — 틀린 통
    ageObj("pub", `d/${seedFile!.id as string}/view.webp`, old);
    await store.put("priv", "f/t-b14-justnow/orig.png", new Uint8Array([1]), { type: "image/png" }); // 방금(시험의 "지금"보다 뒤) — 그대로
    // 어디서도 안 쓰는 꾸밈 그림 · 쓰는 꾸밈 그림(테마가 가리킴)
    await sql`insert into app.files (id, owner_id, state, type, bytes, variants, created_at) values ('t-b14-decor-unused', ${PERSON_ID.owner}, 'decor', 'image/png', 5, '{orig}', ${old}::timestamptz)`;
    await sql`insert into app.files (id, owner_id, state, widget_id, type, bytes, variants, created_at) values ('t-b14-decor-gone-widget', ${PERSON_ID.owner}, 'decor', 'w-없는-위젯', 'image/png', 5, '{orig}', ${old}::timestamptz)`;
    const [usedDecor] = await sql`select f.id from app.files f where f.state = 'decor' and exists (select 1 from app.themes t where t::text like '%' || f.id || '%') limit 1`;
    for (const id of ["t-b14-decor-unused", "t-b14-decor-gone-widget"]) {
      await store.put("pub", `d/${id}/orig.png`, new Uint8Array([1]), { type: "image/png" });
      ageObj("pub", `d/${id}/orig.png`, old);
    }
    // 끝난 것 · 안 끝난 것
    await sql`insert into app.sessions (token_hash, member_id, keep, expires_at) values ('t-b14-session-old-0000000001', ${PERSON_ID.member1}, true, '2020-01-01'), ('t-b14-session-new-0000000001', ${PERSON_ID.member1}, true, '2030-01-01')`;
    await sql`insert into app.rate_counters (kind, key_hash, n, until) values ('login', 't-b14-rate-old', 3, '2020-01-01'), ('login', 't-b14-rate-new', 3, '2030-01-01')`;
    await sql`insert into app.invite_codes (code, made_by, expires_at) values ('T-B14-OLD-CODE', ${PERSON_ID.owner}, '2019-12-01'), ('T-B14-NEW-CODE', ${PERSON_ID.owner}, '2030-01-01')`;

    const r = await runDaily(deps(T0), "cron");
    expect(r.fails).toEqual([]);
    for (const k of keep) expect(hasObj("priv", k), `그대로 ${k}`).toBe(true);
    for (const k of drop) expect(hasObj("priv", k), `지움 ${k}`).toBe(false);
    expect(hasObj("pub", `d/${seedFile!.id as string}/view.webp`), "틀린 통의 사본은 지움").toBe(false);
    expect(hasObj("priv", "f/t-b14-justnow/orig.png"), "방금 만든 것은 그대로").toBe(true);
    expect((await sql`select id from app.files where id in ('t-b14-decor-unused', 't-b14-decor-gone-widget')`).length, "안 쓰는 꾸밈 그림 줄 지움").toBe(0);
    expect(hasObj("pub", "d/t-b14-decor-unused/orig.png")).toBe(false);
    if (usedDecor) expect((await sql`select id from app.files where id = ${usedDecor.id as string}`).length, "테마가 가리키는 꾸밈 그림은 그대로").toBe(1);
    expect((await sql`select token_hash from app.sessions where token_hash like 't-b14-session-%'`).map((x) => x.token_hash)).toEqual(["t-b14-session-new-0000000001"]);
    expect((await sql`select key_hash from app.rate_counters where key_hash like 't-b14-rate-%'`).map((x) => x.key_hash)).toEqual(["t-b14-rate-new"]);
    expect((await sql`select code from app.invite_codes where code like 'T-B14-%'`).map((x) => x.code)).toEqual(["T-B14-NEW-CODE"]);
    expect((await sql`select count(*)::int as n from app.invite_codes where code not like 'T-B14-%'`)[0]!.n, "시험 자료의 초대 코드는 그대로").toBe(snap.invites.length);
    // 저장 공간 크기를 적어 두고 · 연결 점검이 그 값을 써요
    const [d] = await sql`select data from app.job_state where key = 'daily'`;
    expect(typeof (d!.data as { storage_bytes: unknown }).storage_bytes).toBe("number");
    await sql`delete from app.invite_codes where code like 'T-B14-%'`;
    await sql`delete from app.rate_counters where key_hash like 't-b14-rate-%'`;
  },
  // 달마다 사용량 알림 = 주인에게만 · 한 달에 한 번 · 예비 길은 아침 무렵부터(두 문이 같은 규칙)
  Z44: async () => {
    expect((await runDaily(deps(atKst("2020-03-02", 3)), "fallback")).ran, "새벽 3시 — 예비 길은 안 돎").toBe(false);
    expect((await runDaily(deps(atKst("2020-03-02", 7)), "fallback")).ran).toBe(true);
    expect((await notesOf("owner", "usage_check")).length).toBe(1);
    for (const who of ["co", "member1"] as const) expect((await notesOf(who, "usage_check")).length, who).toBe(0);
    // 같은 달 다른 날 — 다시 0 · 다음 달 — 하나 더
    expect((await runDaily(deps(atKst("2020-03-20", 7)), "cron")).ran).toBe(true);
    expect((await notesOf("owner", "usage_check")).length).toBe(1);
    expect((await runDaily(deps(atKst("2020-04-01", 7)), "cron")).ran).toBe(true);
    expect((await notesOf("owner", "usage_check")).length).toBe(2);
    // 알림 창의 글 · 갈 곳(제어판 › 버전 · 공지) — 주인만(시험 자료의 알림은 잠깐 치워요 — 처음 모습은 afterEach가 되살려요)
    await sql`delete from app.notifications where to_id = ${PERSON_ID.owner} and kind <> 'usage_check'`;
    const o = await as("owner");
    const page = (await o.call("notify_list", { page: 1, per: 6 })).body as { data: { items: { kind: string; to: unknown; title: unknown }[] } };
    const it = page.data.items.find((n) => n.kind === "usage_check")!;
    expect(it.to).toEqual({ t: "admin", section: "trash", tab: "ver" });
    expect(it.title).toBeNull();
    // 가짜 문의 날마다 흉내도 같은 규칙(주인에게만 · 한 달에 한 번)
    mutate((db) => {
      db.job_state.usage_month = null;
      db.notifications = [];
      fakeRunDaily(db, atKst("2020-03-02", 7), true);
      fakeRunDaily(db, atKst("2020-03-20", 7), true);
    });
    const fakeNotes = getDb().notifications.filter((n) => n.kind === "usage_check");
    expect(fakeNotes.map((n) => n.to_id)).toEqual([PERSON_ID.owner]);
  },
};

describe("정답지 — B14 줄(서버 문 · 가짜 문 · 길)", () => {
  const lines = SHEET.filter((l) => l.since === "B14" && !l.via.includes("inner"));
  it("B14에서 켠 줄마다 해 보는 일이 있고, 해 보는 일마다 정답지 줄이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("되는 쪽(B14) — 날마다 도는 일 · 연결 점검 · 버전", () => {
  it("한 가지가 실패해도 다음 일은 해요 · 실패한 일은 연결 점검 · 관리 기록에 이름만", async () => {
    const auditBefore = (await sql`select coalesce(max(id), 0)::int as n from app.audit_log`)[0]!.n as number;
    const r = await runDaily(deps(T0, { failStep: "trash" }), "cron");
    expect(r.fails).toEqual(["trash"]);
    expect(r.done).toEqual(["notes", "expired", "old_rows", "files", "backup", "notice"]);
    const [a] = await sql`select action, meta, actor_id from app.audit_log where id > ${auditBefore}`;
    expect(a).toMatchObject({ action: "daily.fail", meta: { steps: ["trash"] }, actor_id: null });
    const o = await as("owner");
    const rows = ((await o.call("health_check")).body as { data: HealthRow[] }).data;
    const daily = rows.find((x) => x.key === "daily")!;
    expect(daily.state).toBe("warn");
    expect(daily.fails).toEqual(["trash"]);
    expect(JSON.stringify(rows)).not.toMatch(/Error|test|stack/);
  });

  it("시간이 다 되면 남은 일은 다음 날 — 알림이 먼저예요", async () => {
    const r = await runDaily(deps(T0, { stopBefore: "expired" }), "cron");
    expect(r.done).toEqual(["notes", "trash"]);
    expect(r.left).toEqual(["expired", "old_rows", "files", "backup", "notice"]);
  });

  it("연결 점검 여덟 줄 — 두 문이 같은 줄 · 같은 차례 · 사진 저장소 · DB 크기는 진짜로 재요", async () => {
    const o = await as("owner");
    const [s, f] = await both(o, "health_check");
    const keys = (x: R) => (x as unknown as { data: HealthRow[] }).data.map((r) => r.key);
    expect(keys(s)).toEqual(keys(f));
    const rows = (s as unknown as { data: HealthRow[] }).data;
    expect(rows.find((r) => r.key === "r2")).toEqual({ key: "r2", state: "ok" });
    expect(rows.find((r) => r.key === "rls")).toMatchObject({ state: "ok", n: 0 });
    expect(rows.find((r) => r.key === "dbsize")!.used).toBeGreaterThan(1_000_000);
    expect(rows.find((r) => r.key === "daily")).toMatchObject({ state: "warn", n: null }); // 아직 한 번도 안 돎
  });

  it("버전 카드 — 공지 파일의 새 버전 · 보안 고침 표시 · 설치한 날", async () => {
    await setNoticeCache(SAMPLE_NOTICE_FILE);
    const o = await as("owner");
    const [s, f] = await both(o, "version_info");
    const drop = (x: R) => ({ ...(x as unknown as { data: Record<string, unknown> }).data, installed_at: null });
    expect(drop(s)).toEqual(drop(f));
    expect((s as unknown as { data: { engine: string; latest: string; latest_note: string; installed_at: string } }).data).toMatchObject({ engine: ENGINE_VERSION, latest: "0.1.1", latest_note: "sec" });
    expect(typeof (s as unknown as { data: { installed_at: unknown } }).data.installed_at).toBe("string");
  });

  it("탭을 열 때 오래됐으면 답을 보낸 뒤에 다시 읽어요(둘이 같은 때 열어도 한 번)", async () => {
    _setNoticeUrlForTests("https://notice.test/notice.json");
    await staleNotice();
    let calls = 0;
    _setNoticeFetchForTests(async () => {
      calls++;
      return new Response(JSON.stringify(SAMPLE_NOTICE_FILE), { status: 200 });
    });
    const o = await as("owner");
    await Promise.all([o.call("version_info"), o.call("notice_list")]);
    expect(calls).toBe(1);
    const list = ((await o.call("notice_list")).body as { data: NoticeItem[] }).data;
    expect(list.map((n) => n.id)).toEqual(["n-3", "n-2", "n-1"]);
    await o.call("notice_list");
    expect(calls, "10분 안에는 다시 안 읽음").toBe(1);
  });

  it("만료 정리는 오래된 관리 기록 · 알림도(정해진 날 뒤) — 지킴이는 그 거래에서만 열려요", async () => {
    await sql.begin(async (tx) => {
      await tx`insert into app.audit_log (at, actor_id, action, meta) values ('2018-01-01', null, 'daily.fail', '{}'::jsonb)`;
    });
    await sql`insert into app.notifications (id, to_id, kind, ref_kind, group_key, created_at) values ('t-b14-note-old', ${PERSON_ID.member1}, 'storage', 'none', 't-b14', '2019-01-01')`;
    const r = await runDaily(deps(T0), "cron");
    expect((r.counts.old_rows as { audit: number; notifications: number }).audit).toBe(1);
    expect((await sql`select id from app.notifications where id = 't-b14-note-old'`).length).toBe(0);
    // 정리 밖에서는 여전히 못 지워요
    await expect(sql`delete from app.audit_log where at < '2019-01-01'`).resolves.toBeDefined();
    await expect(sql`delete from app.audit_log where id = (select max(id) from app.audit_log)`).rejects.toThrow();
  });

  it("예산 — 버전 · 공지 탭 열기 · 점검 · 읽음", async () => {
    await setNoticeCache(SAMPLE_NOTICE_FILE);
    const m = doorMeter();
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    const o = await as("owner");
    metering = m;
    m.reset();
    await Promise.all([o.call("version_info"), o.call("notice_list")]);
    take("버전 · 공지 탭 열기");
    await o.call("health_check");
    take("지금 점검하기");
    await o.call("notice_read", "all");
    take("모두 읽음");
    await o.call("notice_band");
    take("홈 첫 화면의 띠(주인)");
    metering = null;
    console.log(`[예산 B14] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(2)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(2)}KB`).join(" / ")}`);
    expect(overBudget(used[0]![1], BUDGET.screen, used[0]![0])).toEqual([]);
    for (const [n, u] of used.slice(1)) expect(overBudget(u, BUDGET.action, n)).toEqual([]);
  });

  it("날마다 도는 일 한 번의 시간 · DB 물음(시험 자료 홈)", async () => {
    const t = Date.now();
    const r = await runDaily(deps(T0), "cron");
    const ms = Date.now() - t;
    console.log(`[날마다 B14] 한 번 ${ms}ms · 한 일 ${r.done.join(", ")} · ${JSON.stringify(r.counts)}`);
    expect(r.fails).toEqual([]);
    expect(ms).toBeLessThan(20_000);
  });
});

export type { Sql };
