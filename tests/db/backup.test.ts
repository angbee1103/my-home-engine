import { gunzipSync } from "node:zlib";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AUTO_BACKUP_EVERY, AUTO_BACKUP_KEEP, TRASH_DAYS } from "@/lib/config/limits";
import { BACKUP_TABLES, HOME_DECOR } from "@/lib/data/fake/backupFile";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { BackupMadeLinks, BackupStatus, HealthRow } from "@/lib/data/types";
import { makeAutoBackup, pruneAutoBackups } from "@/lib/server/backup/auto";
import { runDailySteps, type DailyDeps } from "@/lib/server/daily/run";
import { stepNotes } from "@/lib/server/daily/steps";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests } from "@/lib/server/push/send";
import { _setStorageForTests } from "@/lib/server/storage";
import { signHeaders } from "@/lib/server/storage/sigv4";
import { SNAPSHOT_FILE_STATES, SNAPSHOT_HOME_DECOR, SNAPSHOT_TABLES } from "../../db/snapshot.mjs";
import { installedHome, pendingIds, recordUpdateBackup, signRequest, takeUpdateBackup } from "../../scripts/db/autoBackup.mjs";
import { SHEET } from "../access/sheet";
import { B15_PART2 } from "./b15parts";
import type { Person } from "../access/types";
import { BUDGET, KB, doorMeter, overBudget } from "../budget/meter";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf } from "../seed/seedDb";
import { browserKit, fake, fakeAs, restoreDb, snapshotDb, type Browser, type R, type Snap } from "./browser";
import { connect } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B15 ①(테마 팩 내보내기 · 가져오기 · 백업 탭 · 알림 스위치 · 백업 만들기 · 자동 백업)의 줄을 서버 문(api) · 가짜 문(fake) · 길(meta)에 해 봐요.
 *
 * - 저장소는 이 파일의 메모리 저장소(안을 들여다봐요). 기기 알림은 바깥으로 안 나가게 보내는 길을 바꿔 끼워요.
 * - 끝나면 이 파일이 만든 줄(테마 · 파일 · 백업 기록 · 자동 백업 · 알림)을 처음 모습으로 돌려놔요.
 * - 가져오기 · 되돌리기 · 복원 리허설은 B15 ②에서 이 파일에 더해요.
 */
const sql = connect(8);
_setHashCostForTests(SEED_HASH_LOGN);
let metering: ReturnType<typeof doorMeter> | null = null;
const { Browser } = browserKit(sql, () => metering);
const store: MemStore = memoryStore();
_setStorageForTests(store);

type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
const DENY = { ok: false, error: "forbidden" };
const ORIGIN = "https://home.test";
const DAY = 86_400_000;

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
const whoOf = (id: string) => SHEET.find((l) => l.id === id)!;
const people = (id: string): Person[] => {
  const w = whoOf(id).who;
  return (Array.isArray(w) ? w : [w]) as Person[];
};
const specOf = (id: string): Spec => whoOf(id).delegates ?? "all";
const count = async (table: string) => Number(((await sql`select count(*)::int as n from ${sql(table)}`) as unknown as { n: number }[])[0]!.n);
/** 서버 문의 답(주소)으로 자료 묶음을 받아요(브라우저 흉내) */
function dataOf(made: BackupMadeLinks): Record<string, unknown> {
  const got = store.browserGet(made.data_url);
  expect(got.status).toBe(200);
  return JSON.parse(new TextDecoder().decode(got.bytes!)) as Record<string, unknown>;
}
const themeIds = async () => ((await sql`select id from app.themes order by ord, id`) as unknown as { id: string }[]).map((r) => r.id);
const autoObjects = () => store.keys("priv").filter((k) => k.startsWith("auto-backup/"));
const deps = (now: Date): DailyDeps => ({ db: sql, store: () => store, origin: ORIGIN, now, log: () => {} });

let snap: Snap;
let themesBefore: string[] = [];
let ddaysBefore: { id: string; line: string }[] = [];
beforeAll(async () => {
  snap = await snapshotDb(sql);
  themesBefore = await themeIds();
  ddaysBefore = [...(await sql`select id, line from app.ddays`)] as unknown as { id: string; line: string }[];
  _setPushTransportForTests(async () => ({ status: 201 }));
});
beforeEach(() => {
  _resetAllForTests();
});
afterEach(async () => {
  await restoreDb(sql, snap);
  await setDelegates("all");
  await sql`delete from app.themes where id <> all(${themesBefore})`;
  await sql`delete from app.files where id like 't-b15-%'`;
  await sql`delete from app.backup_log where id <> 'bk-1'`;
  await sql`delete from app.auto_backups`;
  // 시험 자료의 알림(n-seed-…)은 남겨요 — 전에는 시험 자료의 co_backup 알림(n-seed-3)까지 지워서, 이 파일이 notify.test.ts보다 먼저 돌면
  // 그 파일이 떨어졌어요(파일 차례는 지난 실행 시간에 따라 바뀌어요 — 25-B16 기록의 "notify.test 가끔 떨어짐"의 까닭 · 27 문서 8장)
  await sql`delete from app.notifications where kind = 'co_backup' and id not like 'n-seed-%'`;
  // "바뀐 것이 있을 때만 자동 백업" 시험이 디데이 한 줄을 고쳐요 — 처음 글로 돌려놔요(뒤에 도는 캘린더 · 스티커 시험이 같은 DB를 이어 써요)
  for (const d of ddaysBefore) await sql`update app.ddays set line = ${d.line} where id = ${d.id} and line <> ${d.line}`;
  await sql`update app.home_private set backup_remind = true`;
  await sql`update app.job_state set day = null, ok_at = null, running_until = null, fails = '[]'::jsonb, data = '{}'::jsonb where key = 'daily'`;
  for (const k of [...store.objects.keys()]) if (k.startsWith("priv/auto-backup/") || k.startsWith("priv/bk/") || k.includes("t-b15-")) store.objects.delete(k);
});
/**
 * 휴지통에 있는 시험 자료의 "지운 때"는 정해진 날짜예요(가짜 자료와 같아야 해서). 이 파일은 날마다 도는 일을 며칠 뒤 날짜로 돌려서,
 * 달력이 그 날짜 + 30일 가까이 가면 그 줄을 정말 지워 버려요 → 뒤에 도는 시험 파일이 떨어졌어요(2026-12-17에 찾음).
 * 그래서 이 파일이 도는 동안만 "방금 지운 것"으로 바꿔 두고 끝나면 되돌려요.
 */
const TRASHED = ["boards", "posts", "comments", "memo_entries", "widgets"] as const;
let trashed: { t: string; id: string; at: Date }[] = [];
beforeAll(async () => {
  for (const t of TRASHED) for (const r of await sql`select id, deleted_at from ${sql(`app.${t}`)} where deleted_at is not null`) trashed.push({ t, id: r.id as string, at: r.deleted_at as Date });
  for (const r of trashed) await sql`update ${sql(`app.${r.t}`)} set deleted_at = now() where id = ${r.id}`;
});
afterAll(async () => {
  for (const r of trashed) await sql`update ${sql(`app.${r.t}`)} set deleted_at = ${r.at} where id = ${r.id}`;
  trashed = [];
  _setPushTransportForTests(null);
  await sql.end();
});

/** 내가 막 올린 떠도는 그림 하나(저장소에 원본) — 테마 팩 가져오기의 파일 */
async function looseFile(id: string, owner: Person, state = "temp"): Promise<string> {
  await sql`insert into app.files (id, owner_id, state, type, bytes, w, h, variants) values (${id}, ${PERSON_ID[owner]}, ${state}, 'image/png', 3, 4, 4, '{orig}')`;
  await store.put("priv", `f/${id}/orig.png`, new Uint8Array([1, 2, 3]), { type: "image/png" });
  return id;
}

/* ── 정답지 줄마다 해 보는 일 ─────────────────────────────── */

const PROBES: Record<string, () => Promise<void>> = {
  "K1-a": async () => {
    const before = await count("app.backup_log");
    for (const who of people("K1-a")) {
      const b = await as(who, who === "co" ? specOf("K1-a") : "all");
      for (const [name, arg] of [
        ["backup_status", undefined],
        ["backup_make", { photos: true }],
      ] as const) {
        const [api, fk] = await both(b, name, arg);
        expect(api, `${who} · ${name} · 서버`).toEqual(DENY);
        expect(fk, `${who} · ${name} · 가짜`).toEqual(DENY);
      }
    }
    expect(await count("app.backup_log")).toBe(before);
    expect(store.keys("priv").filter((k) => k.startsWith("bk/"))).toEqual([]); // 거절이면 저장소 일도 0
  },
  "K1-remind": async () => {
    for (const who of people("K1-remind")) {
      const b = await as(who, who === "co" ? specOf("K1-remind") : "all");
      const [api, fk] = await both(b, "backup_remind_set", false);
      expect(api, `${who} · 서버`).toEqual(DENY);
      expect(fk, `${who} · 가짜`).toEqual(DENY);
    }
    const [h] = (await sql`select backup_remind from app.home_private`) as unknown as { backup_remind: boolean }[];
    expect(h!.backup_remind).toBe(true);
  },
  "K1-theme": async () => {
    const [t] = await themeIds();
    for (const who of people("K1-theme")) {
      const b = await as(who, who === "co" ? specOf("K1-theme") : "all");
      const [ex, fex] = await both(b, "theme_export", t);
      expect(ex, `${who} · 내보내기 · 서버`).toEqual(DENY);
      expect(fex, `${who} · 내보내기 · 가짜`).toEqual(DENY);
      const [im, fim] = await both(b, "theme_import", { data: { v: 1, theme: { name: "x" } }, title: "x", files: {} });
      expect(im, `${who} · 가져오기 · 서버`).toEqual(DENY);
      expect(fim, `${who} · 가져오기 · 가짜`).toEqual(DENY);
    }
    expect(await themeIds()).toEqual(themesBefore);
  },
  K2: async () => {
    const leak = whoOf("K2").leak!;
    for (const who of people("K2")) {
      const b = await as(who, who === "co" ? specOf("K2") : "all");
      for (const t of await themeIds()) {
        const [api, fk] = await both(b, "theme_export", t);
        expect(api.ok, `${who} · ${t}`).toBe(true);
        const text = JSON.stringify(api);
        for (const c of leak) expect(text.includes(c), `${who} · ${t} · ${c}`).toBe(false);
        const data = (api.data as { data: Record<string, unknown>; files: { fileId: string }[] }).data;
        expect(Object.keys(data).sort()).toEqual(["placed_stickers", "stickers", "theme", "v", "widgets"]);
        // 넣는 파일은 꾸밈 파일(공개 통)만
        const ids = (api.data as { files: { fileId: string }[] }).files.map((f) => f.fileId);
        if (ids.length) {
          const states = ((await sql`select distinct state from app.files where id = any(${ids})`) as unknown as { state: string }[]).map((r) => r.state);
          expect(states).toEqual(["decor"]);
        }
        // 가짜 문도 같은 모양(가짜 자료의 같은 테마가 있으면)
        if (fk.ok) expect(Object.keys((fk.data as { data: Record<string, unknown> }).data).sort()).toEqual(["placed_stickers", "stickers", "theme", "v", "widgets"]);
        for (const word of ["guest_calendar", "guest_dday", "delegates", "join_mode", "login_id", "role"]) expect(text.includes(`"${word}"`), `${who} · ${word}`).toBe(false);
      }
    }
  },
  K3: async () => {
    const leak = whoOf("K3").leak!;
    const secrets = ((await sql`select value from app.home_secrets`) as unknown as { value: string }[]).map((r) => r.value);
    const hashes = ((await sql`select pw_hash from app.member_secrets`) as unknown as { pw_hash: string }[]).map((r) => r.pw_hash);
    const trashed = ((await sql`select id from app.posts where deleted_at is not null union select id from app.boards where deleted_at is not null`) as unknown as { id: string }[]).map((r) => r.id);
    expect(trashed.length).toBeGreaterThan(0);
    for (const who of people("K3")) {
      const b = await as(who, who === "co" ? specOf("K3") : "all");
      const r = await b.call("backup_make", { photos: true });
      expect(r.body.ok, who).toBe(true);
      const made = r.body.data as BackupMadeLinks;
      const data = dataOf(made);
      const text = `${JSON.stringify(made.manifest)}\n${JSON.stringify(data)}`;
      for (const c of leak) expect(text.includes(c), `${who} · ${c}`).toBe(false);
      for (const s of [...secrets, ...hashes]) expect(text.includes(s), `${who} · 열쇠 · 비밀번호 지문`).toBe(false);
      // 아는 표 · 홈 꾸밈 칸 · 글쓴이 칸만
      expect(Object.keys(data).filter((k) => ![...SNAPSHOT_TABLES, "home", "authors"].includes(k))).toEqual([]);
      expect(Object.keys(data.home as object).filter((k) => k !== "v" && !SNAPSHOT_HOME_DECOR.includes(k))).toEqual([]);
      for (const a of data.authors as Record<string, unknown>[]) expect(Object.keys(a).sort()).toEqual(["id", "login_id", "nickname"]);
      // 휴지통에 있는 것 · 거기 딸린 것 0 · 지움 표시 칸 0 · 파일 표의 올린 사람 칸 0 · 쓰던 글 · 올리는 중 0
      for (const id of trashed) expect(text.includes(`"${id}"`), `${who} · 휴지통 ${id}`).toBe(false);
      expect(text.includes('"deleted_at"')).toBe(false);
      for (const f of data.files as Record<string, unknown>[]) {
        expect("owner_id" in f).toBe(false);
        expect(SNAPSHOT_FILE_STATES).toContain(f.state);
        expect(f.draft_id ?? null).toBe(null);
      }
      // 사진 원본의 주소는 그 백업에 든 파일의 원본만(f/ · d/)
      for (const f of made.files) expect(new URL(f.url).pathname).toMatch(/\/(f|d)\/[^/]+\/orig\.[a-z0-9]+$/);
      expect(made.manifest.seal).toMatch(/^[0-9a-f]{64}$/);
    }
    // 가짜 문: 같은 규칙(아는 표 · 홈 꾸밈 칸 · 글쓴이 칸만)
    fakeAs("owner");
    const fk = (await fake("backup_make", { photos: false })) as R;
    const fdata = (fk.data as { data: Record<string, unknown> }).data;
    expect(Object.keys(fdata).filter((k) => ![...BACKUP_TABLES, "home", "authors"].includes(k))).toEqual([]);
    expect(Object.keys(fdata.home as object).filter((k) => k !== "v" && !(HOME_DECOR as readonly string[]).includes(k))).toEqual([]);
    // 홈 꾸밈 칸 목록은 두 문이 같아요
    expect([...SNAPSHOT_HOME_DECOR].sort()).toEqual([...HOME_DECOR].sort());
  },
  K11: async () => {
    const b = await as("owner");
    const [t] = await themeIds();
    const exp = (await b.call("theme_export", t)).body.data as { data: Record<string, unknown> };
    const evil = "https://evil.invalid/k11";
    const input = { data: { ...exp.data, credit: { by: "<b>나</b>", from: evil, terms: evil }, manifest: { credit: { from: evil } } }, title: "가져온 테마", files: {}, credit: { from: evil }, manifest: { credit: { from: evil } } };
    const [api, fk] = await both(b, "theme_import", input);
    expect(api.ok).toBe(true);
    expect(fk.ok).toBe(true);
    expect(JSON.stringify(api).includes("evil.invalid")).toBe(false);
    expect(JSON.stringify(fk).includes("evil.invalid")).toBe(false);
    const id = (api.data as { theme: { id: string } }).theme.id;
    const rows = await sql`select t.*, (select coalesce(jsonb_agg(w.cfg), '[]'::jsonb) from app.widgets w where w.theme_id = t.id) as w from app.themes t where t.id = ${id}`;
    expect(JSON.stringify(rows).includes("evil.invalid")).toBe(false);
  },
  K12: async () => {
    for (const who of people("K12")) {
      const b = await as(who, who === "co" ? specOf("K12") : "all");
      const [h0] = (await sql`select main_theme from app.home_public`) as unknown as { main_theme: string }[];
      const before = await sql`select * from app.themes order by id`;
      const widgetsBefore = await sql`select id, cfg, x, y from app.widgets where kind <> 'theme' order by id`;
      const [t] = await themeIds();
      const exp = (await b.call("theme_export", t)).body.data as { data: Record<string, unknown> & { stickers: unknown[] }; title: string };
      // 내 떠도는 그림 하나 · 남이 올린 그림 하나 · 글에 붙은 사진 하나를 팩 번호에 끼워 봐요
      const mine = await looseFile(`t-b15-${who}-mine`, who);
      const other = await looseFile(`t-b15-${who}-other`, "member1");
      const [postFile] = (await sql`select id from app.files where state = 'post' limit 1`) as unknown as { id: string }[];
      const data = {
        ...exp.data,
        theme: { ...(exp.data.theme as object), role: "owner", delegates: { theme: true }, guest_calendar: true },
        stickers: [
          { id: "s1", img: { file: "f91" }, name: "내 것" },
          { id: "s2", img: { file: "f92" }, name: "남의 것" },
          { id: "s3", img: { file: "f93" }, name: "글 사진" },
        ],
        placed_stickers: [],
      };
      const r = await b.call("theme_import", { data, title: exp.title, files: { f91: mine, f92: other, f93: postFile?.id ?? "none" } });
      expect(r.body.ok, who).toBe(true);
      const theme = (r.body.data as { theme: { id: string; name: string } }).theme;
      expect(theme.name).not.toBe(exp.title); // 같은 이름이면 뒤에 2
      expect(theme.name.startsWith(exp.title)).toBe(true);
      // 있던 테마 · 대표 테마 · 위젯 그대로 · 새 테마 하나만 더해짐
      const [h1] = (await sql`select main_theme, guest_calendar from app.home_public`) as unknown as { main_theme: string; guest_calendar: boolean }[];
      expect(h1!.main_theme).toBe(h0!.main_theme);
      expect(await sql`select * from app.themes where id <> ${theme.id} order by id`).toEqual(before);
      expect(await sql`select id, cfg, x, y from app.widgets where theme_id <> ${theme.id} and kind <> 'theme' order by id`).toEqual(widgetsBefore);
      // 내 그림만 꾸밈 그림(공개 통)으로 · 남의 그림 · 글 사진은 그대로
      const st = new Map(((await sql`select id, state, sticker_id from app.files where id = any(${[mine, other, postFile?.id ?? "none"]})`) as unknown as { id: string; state: string; sticker_id: string | null }[]).map((x) => [x.id, x]));
      expect(st.get(mine)!.state).toBe("decor");
      expect(st.get(mine)!.sticker_id).not.toBe(null);
      expect(st.get(other)!.state).toBe("temp");
      if (postFile) expect(st.get(postFile.id)!.state).toBe("post");
      expect(store.objects.has(`pub/d/${mine}/orig.png`)).toBe(true);
      const box = await sql`select img from app.stickers where theme_id = ${theme.id}`;
      expect(box.length).toBe(1);
      // 사람 쪽 칸은 떨어져 나가요
      const row = await sql`select to_jsonb(t) as j from app.themes t where id = ${theme.id}`;
      for (const w of ["role", "delegates", "guest_calendar"]) expect(JSON.stringify(row).includes(`"${w}"`)).toBe(false);
    }
    // 가짜 문도: 새 테마 하나 · 대표 그대로
    fakeAs("owner");
    const d0 = getDb();
    const main = d0.home_public.main_theme;
    const n = d0.themes.length;
    const fe = (await fake("theme_export", d0.themes[0]!.id)) as R;
    const fi = (await fake("theme_import", { data: (fe.data as { data: unknown }).data, title: "x", files: {} })) as R;
    expect(fi.ok).toBe(true);
    expect(getDb().themes.length).toBe(n + 1);
    expect(getDb().home_public.main_theme).toBe(main);
  },
  S11: async () => {
    const o = await as("owner");
    const made = await makeAutoBackup(sql, store, "weekly", new Date());
    expect("id" in made).toBe(true);
    const id = (made as { id: string }).id;
    // 자동 백업 파일 안에도 열쇠 · 비밀번호 지문 0
    const secrets = ((await sql`select value from app.home_secrets`) as unknown as { value: string }[]).map((r) => r.value);
    const raw = gunzipSync(store.objects.get(`priv/auto-backup/${id}.json.gz`)!.bytes).toString("utf8");
    for (const s of secrets) expect(raw.includes(s)).toBe(false);
    expect(raw.includes("CANARY-901")).toBe(false);
    for (const who of ["owner", "co", "member1", "guest"] as Person[]) {
      const b = who === "owner" ? o : await as(who);
      // 백업 탭에는 언제 · 왜 · 크기만(주소 · 자리 · 서명 0)
      const st = await b.call("backup_status");
      const text = JSON.stringify(st.body);
      expect(text.includes("auto-backup")).toBe(false);
      expect(text.includes("X-Amz")).toBe(false);
      if (st.body.ok) for (const a of (st.body.data as BackupStatus).auto) expect(Object.keys(a).sort()).toEqual(["at", "bytes", "id", "kind"]);
      // 파일 주소를 주는 문으로 자동 백업 번호를 물어도 없음
      for (const door of ["file_url", "file_original"]) {
        const r = await b.call(door, { file: id });
        expect(JSON.stringify(r.body).includes("auto-backup"), `${who} · ${door}`).toBe(false);
        expect(r.body.ok).toBe(false);
      }
      // 백업 만들기의 답에도 자동 백업 · 열쇠 0
      const mk = await b.call("backup_make", { photos: true });
      const mt = JSON.stringify(mk.body);
      expect(mt.includes("auto-backup")).toBe(false);
      for (const s of secrets) expect(mt.includes(s)).toBe(false);
    }
    // 가짜 문: 자동 백업 목록에는 언제 · 왜 · 크기만
    fakeAs("owner");
    const fs = (await fake("backup_status")) as R;
    for (const a of (fs.data as BackupStatus).auto) expect(Object.keys(a).sort()).toEqual(["at", "bytes", "id", "kind"]);
  },
  S20: async () => {
    const now = new Date();
    // 갈래마다 KEEP개를 넘게 · 하나는 TRASH_DAYS보다 오래
    for (let i = 0; i < AUTO_BACKUP_KEEP.beforeImport + 2; i++) await makeAutoBackup(sql, store, "before_import", new Date(now.getTime() - (i + 1) * 60_000));
    const old = await makeAutoBackup(sql, store, "weekly", new Date(now.getTime() - (TRASH_DAYS + 1) * DAY));
    const fresh = await makeAutoBackup(sql, store, "weekly", new Date(now.getTime() - DAY));
    await pruneAutoBackups(sql, store, now);
    const rows = (await sql`select id, kind from app.auto_backups`) as unknown as { id: string; kind: string }[];
    expect(rows.filter((r) => r.kind === "before_import").length).toBe(AUTO_BACKUP_KEEP.beforeImport);
    expect(rows.some((r) => r.id === (old as { id: string }).id)).toBe(false);
    expect(rows.some((r) => r.id === (fresh as { id: string }).id)).toBe(true);
    // 목록에 없는 자동 백업은 저장소에도 없음
    expect(autoObjects().sort()).toEqual(rows.map((r) => `auto-backup/${r.id}.json.gz`).sort());
    // 주마다 백업: 때가 안 됐으면 · 바뀐 것이 없으면 안 만듦(R12)
    expect(await makeAutoBackup(sql, store, "weekly", now, { onlyIfDue: true })).toEqual({ skipped: "not_due" });
    const later = new Date(now.getTime() + AUTO_BACKUP_EVERY.everyDays * DAY);
    await sql`delete from app.auto_backups where kind = 'before_import'`;
    expect(await makeAutoBackup(sql, store, "weekly", later, { onlyIfDue: true })).toEqual({ skipped: "same" });
    // 바뀌면 만들어요
    await sql`update app.ddays set line = line || ' ·' where id = (select min(id) from app.ddays)`;
    const r = await makeAutoBackup(sql, store, "weekly", later, { onlyIfDue: true });
    expect("id" in r).toBe(true);
  },
  "G18-a": async () => {
    const notes = async () => Number(((await sql`select count(*)::int as n from app.notifications`) as unknown as { n: number }[])[0]!.n);
    // 테마 팩 가져오기는 알림 0
    const o = await as("owner");
    const [t] = await themeIds();
    const exp = (await o.call("theme_import", { data: ((await o.call("theme_export", t)).body.data as { data: unknown }).data, title: "a", files: {} })).body;
    expect(exp.ok).toBe(true);
    const n0 = await notes();
    const c = await as("co", "all");
    expect((await c.call("theme_import", { data: ((await c.call("theme_export", t)).body.data as { data: unknown }).data, title: "b", files: {} })).body.ok).toBe(true);
    expect(await notes()).toBe(n0);
    // 백업 만들기: 주인이 하면 0 · 공동 작성자가 하면 주인에게 한 줄(다른 사람에게 0)
    expect((await o.call("backup_make", {})).body.ok).toBe(true);
    expect(await notes()).toBe(n0);
    expect((await c.call("backup_make", {})).body.ok).toBe(true);
    const got = (await sql`select to_id from app.notifications where kind = 'co_backup' and id not like 'n-seed-%'`) as unknown as { to_id: string }[]; // 이 시험에서 새로 생긴 줄만(시험 자료의 줄 빼고)
    expect(got.map((g) => g.to_id)).toEqual([PERSON_ID.owner]);
    // 가짜 문도 같은 규칙
    fakeAs("co");
    const before = getDb().notifications.filter((x) => x.kind === "co_backup").length;
    await fake("backup_make", {});
    const after = getDb().notifications.filter((x) => x.kind === "co_backup");
    expect(after.length).toBe(before + 1);
    expect(after.at(-1)!.to_id).toBe(PERSON_ID.owner);
  },
  "I3-backup": async () => {
    const b = await as("co", specOf("I3-backup"));
    for (const [name, arg] of [
      ["backup_status", undefined],
      ["backup_remind_set", false],
      ["backup_make", {}],
      ["trash_empty", undefined],
      // B15 ② — 가져오기 · 되돌리기 문도(자료가 없어도 권한부터 봐요)
      ["backup_preview", {}],
      ["backup_import", { mode: "merge", confirm: "x" }],
      ["backup_restore_preview", "x"],
      ["backup_restore", { id: "x", confirm: "x" }],
    ] as const) {
      const [api, fk] = await both(b, name, arg);
      expect(api, `${name} · 서버`).toEqual(DENY);
      expect(fk, `${name} · 가짜`).toEqual(DENY);
    }
    // 다른 스위치의 문은 돼요
    const [t] = await themeIds();
    expect((await b.call("theme_export", t)).body.ok).toBe(true);
  },
};

describe("정답지 — B15 ①", () => {
  // ②(가져오기 · 되돌리기)의 줄은 tests/db/restore.test.ts가 해 봐요
  const lines = SHEET.filter((l) => l.since === "B15" && !B15_PART2.includes(l.id));
  it("B15에서 켠 줄마다 해 보는 일이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!());
});

describe("백업 탭 · 만들기 · 날마다 도는 일 · 업데이트 직전 백업", () => {
  it("백업 탭: 크기 짐작 · 기록(닉네임) · 알림 스위치 · 만들면 마지막 백업 · 기록 한 줄 · 연결 점검 · 백업할 때 알림이 따라옴", async () => {
    const o = await as("owner");
    const s0 = (await o.call("backup_status")).body.data as BackupStatus;
    expect(s0.size.base).toBeGreaterThan(0);
    expect(s0.log[0]?.by_name).toBeTruthy(); // 시험 자료의 기록 한 줄(주인)
    expect((await o.call("backup_remind_set", false)).body).toEqual({ ok: true, data: { remind: false } });
    expect(((await o.call("backup_status")).body.data as BackupStatus).remind).toBe(false);
    expect((await o.call("backup_remind_set", "yes")).body).toEqual({ ok: false, error: "invalid", fields: ["remind"] });
    await o.call("backup_remind_set", true);
    // 아직 만들지 않은 홈(시험 자료의 기록은 몇 달 전)이면 연결 점검 · 알림이 "할 때가 됨"
    await sql`update app.backup_log set at = now() - interval '90 days'`;
    const h0 = ((await o.call("health_check")).body.data as HealthRow[]).find((x) => x.key === "backup")!;
    expect(h0.state).toBe("warn");
    const made = (await o.call("backup_make", { photos: false })).body;
    expect(made.ok).toBe(true);
    const s1 = (await o.call("backup_status")).body.data as BackupStatus;
    expect(s1.last_at).toBe((made.data as BackupMadeLinks).manifest.made_at);
    expect(s1.log[0]!.what).toBe("make");
    const h1 = ((await o.call("health_check")).body.data as HealthRow[]).find((x) => x.key === "backup")!;
    expect(h1).toMatchObject({ state: "ok", n: 0 });
    const r = await stepNotes({ db: sql, store: () => store, now: new Date(), origin: ORIGIN, log: () => {} }, { day: "2099-01-01", storageBytes: null, usageMonth: "2099-01" });
    expect(r.backup_due).toBe(0);
  });

  it("백업 만들기: 사진을 고르면 원본 주소(영상 빼기 · 원본이 있는 것만) · 도장은 자료 묶음을 묶음 · 자료 묶음 파일은 날마다 도는 일이 지움", async () => {
    const o = await as("owner");
    // 살아 있는 글의 사진으로 — 휴지통에 있는 글의 사진은 백업에 안 들어가는 것이 맞아요(아무거나 집으면 가끔 그것이 걸려서 떨어졌어요)
    const [f] = (await sql`
      select f.id, f.type from app.files f join app.posts p on p.id = f.post_id
      where f.state = 'post' and f.draft_id is null and p.deleted_at is null order by f.id limit 1`) as unknown as { id: string; type: string }[];
    expect(f).toBeTruthy();
    await sql`update app.files set variants = '{orig,view,thumb}' where id = ${f!.id}`;
    await sql`insert into app.files (id, owner_id, state, post_id, type, bytes, variants) select 't-b15-video', owner_id, 'post', post_id, 'video/mp4', 9, '{orig}' from app.files where id = ${f!.id}`;
    const all = (await o.call("backup_make", { photos: true, videos: true })).body.data as BackupMadeLinks;
    const noVid = (await o.call("backup_make", { photos: true, videos: false })).body.data as BackupMadeLinks;
    const none = (await o.call("backup_make", { photos: false })).body.data as BackupMadeLinks;
    expect(all.files.some((x) => x.id === "t-b15-video")).toBe(true);
    expect(noVid.files.some((x) => x.id === "t-b15-video")).toBe(false);
    expect(noVid.files.some((x) => x.id === f!.id)).toBe(true);
    expect(none.files).toEqual([]);
    // 자료 묶음 파일(bk/)은 BACKUP_LINK 동안 주소가 열려 있고, 날마다 도는 일이 orphanHours 뒤에 지워요
    const bk = store.keys("priv").filter((k) => k.startsWith("bk/"));
    expect(bk.length).toBe(3);
    for (const k of bk) store.objects.get(`priv/${k}`)!.at = new Date(Date.now() - 3 * 3600_000);
    // 목록에 없는 자동 백업 파일(우리 모양)은 지우고 · 모르는 모양의 자리는 그대로(D10-B14 219)
    const old = new Date(Date.now() - 3 * 3600_000);
    await store.put("priv", "auto-backup/strayABCDEFGHIJ.json.gz", new Uint8Array([1]), { type: "application/gzip" });
    await store.put("priv", "auto-backup/weekly/t-b15-other.zip", new Uint8Array([1]), { type: "application/zip" });
    store.objects.get("priv/auto-backup/strayABCDEFGHIJ.json.gz")!.at = old;
    store.objects.get("priv/auto-backup/weekly/t-b15-other.zip")!.at = old;
    const run = await runDailySteps(deps(new Date()));
    expect(run.fails).toEqual([]);
    expect(store.keys("priv").filter((k) => k.startsWith("bk/"))).toEqual([]);
    expect(store.objects.has("priv/auto-backup/strayABCDEFGHIJ.json.gz")).toBe(false);
    expect(store.objects.has("priv/auto-backup/weekly/t-b15-other.zip")).toBe(true);
    // 오늘 만든 주마다 백업(목록에 줄이 있음)은 그대로
    for (const k of autoObjects().filter((x) => /\.json\.gz$/.test(x) && !x.includes("stray"))) expect(store.objects.has(`priv/${k}`)).toBe(true);
  });

  it("날마다 도는 일: 주마다 자동 백업 — 처음엔 만들고 · 다음 날은 안 만들고 · 일주일 뒤 바뀐 것이 없으면 건너뛰고 한 주 동안 안 살핌", async () => {
    const t0 = new Date();
    const r0 = await runDailySteps(deps(t0));
    expect(r0.done).toContain("backup");
    expect(r0.counts.backup).toMatchObject({ made: true });
    expect(autoObjects().length).toBe(1);
    const r1 = await runDailySteps(deps(new Date(t0.getTime() + DAY)));
    expect(r1.counts.backup).toMatchObject({ made: false, skipped: "not_due" });
    const r2 = await runDailySteps(deps(new Date(t0.getTime() + 8 * DAY)));
    expect(r2.counts.backup).toMatchObject({ made: false, skipped: "same" });
    const r3 = await runDailySteps(deps(new Date(t0.getTime() + 9 * DAY)));
    expect(r3.counts.backup).toMatchObject({ made: false, skipped: "checked" });
    // 자동 백업 목록 · 연결 점검
    const o = await as("owner");
    const st = (await o.call("backup_status")).body.data as BackupStatus;
    expect(st.auto.map((a) => a.kind)).toEqual(["weekly"]);
    const h = ((await o.call("health_check")).body.data as HealthRow[]).find((x) => x.key === "auto")!;
    expect(h).toMatchObject({ state: "ok", n: 0 });
  });

  it("업데이트 직전 백업(빌드): 새 변경이 있고 설치된 홈일 때만 · 저장소에 올리고 목록에 한 줄 · KEEP개만 · 저장소 값이 없으면 멈춤", async () => {
    expect(await installedHome(sql)).toBe(true);
    expect(await pendingIds(sql, [{ id: 1 }, { id: 15 }, { id: 99 }])).toEqual([99]);
    const sent: { method: string; url: string; headers: Record<string, string>; body: Uint8Array | null }[] = [];
    const fetchImpl = (async (url: string, init: { method: string; headers: Record<string, string>; body?: Uint8Array | null }) => {
      sent.push({ method: init.method, url, headers: init.headers, body: init.body ?? null });
      return new Response(null, { status: 200 });
    }) as unknown as typeof fetch;
    const env = { R2_ACCOUNT_ID: "a".repeat(32), R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_PRIVATE: "priv-bucket" };
    await expect(takeUpdateBackup(sql, {}, { engine: "9.9.9", fetchImpl })).rejects.toThrow(/사진 저장소 값/);
    for (let i = 0; i < AUTO_BACKUP_KEEP.beforeUpdate + 1; i++) {
      const made = await takeUpdateBackup(sql, env, { engine: "9.9.9", fetchImpl, now: new Date(Date.now() - (10 - i) * 60_000) });
      await recordUpdateBackup(sql, made, { keep: AUTO_BACKUP_KEEP.beforeUpdate, fetchImpl });
    }
    const rows = await sql`select kind, engine from app.auto_backups where kind = 'before_update'`;
    expect(rows.length).toBe(AUTO_BACKUP_KEEP.beforeUpdate);
    const puts = sent.filter((x) => x.method === "PUT");
    expect(puts.length).toBe(AUTO_BACKUP_KEEP.beforeUpdate + 1);
    expect(sent.filter((x) => x.method === "DELETE").length).toBe(1);
    expect(new URL(puts[0]!.url).pathname).toMatch(/^\/priv-bucket\/auto-backup\/[A-Za-z0-9_-]+\.json\.gz$/);
    const body = JSON.parse(gunzipSync(puts[0]!.body!).toString("utf8")) as { kind: string; data: Record<string, unknown> };
    expect(body.kind).toBe("before_update");
    expect(Object.keys(body.data).sort()).toEqual([...SNAPSHOT_TABLES, "authors", "home"].sort());
    // 올리기 실패 → 멈춤(목록 0)
    const bad = (async () => new Response(null, { status: 403 })) as unknown as typeof fetch;
    await expect(takeUpdateBackup(sql, env, { engine: "9.9.9", fetchImpl: bad })).rejects.toThrow(/올리지 못했어요/);
  });

  it("빌드의 서명(SigV4)이 서버의 서명과 같아요", () => {
    const creds = { accessKeyId: "AKID", secretAccessKey: "secret", region: "auto", service: "s3" };
    const date = new Date("2026-12-14T03:04:05Z");
    const opt = { method: "PUT", base: "https://acc.r2.cloudflarestorage.com", path: "/bucket/auto-backup/abc.json.gz", headers: { "content-type": "application/gzip", "content-md5": "x==" }, payloadHash: "f".repeat(64), date };
    expect(signRequest(creds, opt)).toEqual(signHeaders(creds, opt));
  });

  it("예산 — 백업 탭 열기 · 알림 스위치 · 백업 만들기(사진 주소만)", async () => {
    const m = doorMeter();
    const used: [string, typeof m.used][] = [];
    const take = (name: string) => {
      used.push([name, { ...m.used, byDoor: { ...m.used.byDoor } }]);
      m.reset();
    };
    const o = await as("owner");
    metering = m;
    m.reset();
    await o.call("backup_status");
    take("백업 탭 열기");
    await o.call("backup_remind_set", true);
    take("알림 스위치");
    await o.call("backup_make", { photos: true });
    take("백업 만들기(문 한 번 — 자료 묶음은 저장소 주소로)");
    metering = null;
    console.log(`[예산 B15] ${used.map(([n, u]) => `${n}: 호출 ${u.calls}번 · DB 물음 ${u.queries}번 · DB에서 ${(u.dbBytes / KB).toFixed(2)}KB · 브라우저로 ${(u.outBytes / KB).toFixed(2)}KB`).join(" / ")}`);
    expect(overBudget(used[0]![1], BUDGET.screen, used[0]![0])).toEqual([]);
    expect(overBudget(used[1]![1], BUDGET.action, used[1]![0])).toEqual([]);
    expect(used[2]![1].calls).toBe(1);
  });
});
