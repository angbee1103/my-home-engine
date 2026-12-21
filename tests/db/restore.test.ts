import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import postgres, { type Sql } from "postgres";
import sharp from "sharp";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";
import { BACKUP_PART, TRASH_DAYS, UPLOAD_QUOTA } from "@/lib/config/limits";
import { _resetAllForTests, getDb, mutate } from "@/lib/data/fake/store";
import type { BackupMadeLinks, BackupPreview } from "@/lib/data/types";
import { makeAutoBackup } from "@/lib/server/backup/auto";
import { BACKUP_TABLES_SERVER } from "@/lib/server/backup/read";
import { readStageToken, stageToken, unpackJson } from "@/lib/server/backup/stage";
import { stepFiles } from "@/lib/server/daily/steps";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests } from "@/lib/server/push/send";
import { _setStorageForTests } from "@/lib/server/storage";
import { applyMigrations } from "../../db/runner.mjs";
import { SNAPSHOT_TABLES, canonical, takeSnapshot } from "../../db/snapshot.mjs";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { KB, doorMeter } from "../budget/meter";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf, seedDb } from "../seed/seedDb";
import * as serverDoors from "@/lib/data/server/backup";
import { B15_PART2 } from "./b15parts";
import { browserKit, fake, fakeAs, type Browser, type R } from "./browser";
import { ROOT } from "./helpers";
import { memoryStore, type MemStore } from "./memStore";

/**
 * 정답지 — B15 ②(백업 가져오기 · 되돌리기)의 줄 + **복원 리허설**(백업 → 자료 지움 → 되돌림 → 그대로인지) + 실험 21 · 23.
 *
 * - "바꾸기"는 홈의 글 · 꾸밈을 통째로 갈아 끼워서, 다른 시험 파일이 같이 쓰는 DB에서는 돌리지 않아요.
 *   시험마다 **새 DB**(변경 전부 + 시험 자료를 넣어 둔 본 DB를 베낀 것)를 만들어 쓰고 지워요.
 *   새 DB를 만들 수 없는 곳(자동 시험의 Supabase 묶음)에서는 건너뛰어요(PostgreSQL 16 묶음에서 돌아요).
 * - 저장소는 시험마다 새 메모리 저장소(안을 들여다봐요). 기기 알림은 바깥으로 안 나가게.
 * - 브라우저 쪽 문(lib/data/server/backup.ts)이 하는 차례를 그대로 흉내 내요: 눌러 담아 임시 자리에 올림 → 요약 → 사진 한 장씩 → 가져오기.
 */

const ADMIN = inject("adminUrl");
const DENY = { ok: false, error: "forbidden" };
type Spec = "all" | "none" | `only:${string}` | `except:${string}`;
type Env = { sql: Sql; Browser: ReturnType<typeof browserKit>["Browser"]; store: MemStore; name: string };
type Payload = { manifest: Record<string, unknown>; data: Record<string, unknown> };
type Photo = { id: string; path: string; type: string; bytes: Uint8Array };

_setHashCostForTests(SEED_HASH_LOGN);
const TMPL = `v2r_tmpl_${process.pid}`;
let root: Sql | null = null;
let seq = 0;
let env: Env | null = null;
let metering: ReturnType<typeof doorMeter> | null = null;
const dbUrl = (name: string) => {
  const u = new URL(ADMIN!);
  u.pathname = `/${name}`;
  return u.toString();
};

beforeAll(async () => {
  _setPushTransportForTests(async () => ({ status: 201 }));
  if (!ADMIN) return;
  root = postgres(ADMIN, { max: 1, onnotice: () => {} });
  await root.unsafe(`drop database if exists ${TMPL} with (force)`);
  await root.unsafe(`create database ${TMPL}`);
  const s = postgres(dbUrl(TMPL), { max: 1, prepare: false, onnotice: () => {} });
  await s.unsafe(readFileSync(join(ROOT, "db/support/local-shim.sql"), "utf8"));
  await applyMigrations(s, { dir: join(ROOT, "db/migrations"), engine: "test" });
  await seedDb(s);
  await s.end();
});
afterAll(async () => {
  _setPushTransportForTests(null);
  if (!root) return;
  await root.unsafe(`drop database if exists ${TMPL} with (force)`);
  await root.end();
});

/** 시험 하나의 새 DB(본 DB를 베낌) · 새 저장소 · 새 브라우저 틀 */
async function fresh(): Promise<Env> {
  const name = `v2r_${process.pid}_${++seq}`;
  await root!.unsafe(`create database ${name} template ${TMPL}`);
  const sql = postgres(dbUrl(name), { max: 8, prepare: false, onnotice: () => {} });
  const { Browser } = browserKit(sql, () => metering);
  const store = memoryStore();
  _setStorageForTests(store);
  env = { sql, Browser, store, name };
  return env;
}
beforeEach(() => {
  _resetAllForTests();
});
afterEach(async () => {
  metering = null;
  if (!env) return;
  await env.sql.end();
  await root!.unsafe(`drop database if exists ${env.name} with (force)`);
  env = null;
});

/* ── 도우미 ─────────────────────────────────────────────── */

async function as(e: Env, who: Person, spec: Spec = "all"): Promise<Browser> {
  await e.sql`update app.home_private set delegates = ${e.sql.json(delegatesOf(spec))}`;
  mutate((db) => {
    db.home_private.delegates = { ...db.home_private.delegates, ...delegatesOf(spec) };
  });
  const b = new e.Browser();
  if (who !== "guest" && who !== "left") await b.signIn(who as Exclude<Person, "guest" | "left">);
  fakeAs(who);
  return b;
}
const homeName = async (e: Env) => ((await e.sql`select name from app.home_public`) as unknown as { name: string }[])[0]!.name;
const n = async (e: Env, q: string) => Number(((await e.sql.unsafe(q)) as unknown as { n: number }[])[0]!.n);
const snap = async (e: Env) => canonical((await takeSnapshot(e.sql)).data as Record<string, unknown>);
/** 두 모습이 같은지 — 다르면 어느 표가 다른지 보여 줘요 */
function sameSnap(a: string, b: string): void {
  if (a === b) return;
  const lines = (x: string) => new Map(x.split("\n").map((l) => [l.slice(0, l.indexOf(":")), l]));
  const la = lines(a);
  const lb = lines(b);
  const diff = [...new Set([...la.keys(), ...lb.keys()])].filter((k) => la.get(k) !== lb.get(k));
  const first = diff[0]!;
  const x = la.get(first) ?? "";
  const y = lb.get(first) ?? "";
  let i = 0;
  while (i < x.length && x[i] === y[i]) i++;
  expect({ tables: diff, at: first, before: x.slice(Math.max(0, i - 120), i + 200), after: y.slice(Math.max(0, i - 120), i + 200) }).toEqual({ tables: [] });
}
const png = async (w = 24, h = 18, bg = "#3a6") => new Uint8Array(await sharp({ create: { width: w, height: h, channels: 3, background: bg } }).png().toBuffer());
const sha = async (b: Uint8Array) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b as BufferSource))].map((x) => x.toString(16).padStart(2, "0")).join("");

/** 서버 문으로 백업 파일 만들기(브라우저 흉내 — 자료 묶음 · 사진 원본을 주소로 받아요) */
async function makeFile(e: Env, b: Browser, photos = false): Promise<{ payload: Payload; files: Photo[] }> {
  const r = await b.call("backup_make", { photos });
  expect(r.body.ok, JSON.stringify(r.body)).toBe(true);
  const made = r.body.data as BackupMadeLinks;
  const data = JSON.parse(new TextDecoder().decode(e.store.browserGet(made.data_url).bytes!)) as Record<string, unknown>;
  const files: Photo[] = [];
  const list: Record<string, unknown>[] = [];
  for (const f of made.files) {
    const got = e.store.browserGet(f.url);
    if (got.status !== 200 || !got.bytes) continue;
    files.push({ id: f.id, path: f.path, type: f.type, bytes: got.bytes });
    list.push({ id: f.id, path: f.path, type: f.type, bytes: got.bytes.byteLength, sha256: await sha(got.bytes) });
  }
  return { payload: { manifest: { ...made.manifest, files: list }, data }, files };
}

/** 눌러 담은 자료 묶음을 임시 자리에 올려요 → 번호 */
async function stage(e: Env, b: Browser, body: Uint8Array | Payload): Promise<{ id: string; r: R }> {
  const gz = body instanceof Uint8Array ? body : new Uint8Array(gzipSync(Buffer.from(JSON.stringify(body))));
  const st = await b.call("backup_stage", { bytes: gz.byteLength });
  if (!st.body.ok) return { id: "", r: st.body };
  const t = st.body.data as { id: string; put_url: string };
  expect(e.store.browserPut(t.put_url, gz, { type: "application/gzip" })).toBe(200);
  return { id: t.id, r: st.body };
}
async function preview(e: Env, b: Browser, p: Payload, fileIds: string[] = []): Promise<R> {
  const s = await stage(e, b, p);
  if (!s.r.ok) return s.r;
  return (await b.call("backup_preview", { stage: s.id, file_ids: fileIds })).body;
}
type Pv = BackupPreview & { stage: string; need: string[] };
/** 가져오기 전부(요약 → 올려야 할 사진만 한 장씩 → 가져오기) */
async function importFile(e: Env, b: Browser, p: Payload, mode: "merge" | "replace", files: Photo[] = [], confirm?: string): Promise<R> {
  const pv = await preview(e, b, p, files.map((f) => f.id));
  if (!pv.ok) return pv;
  const d = pv.data as Pv;
  const photos: Record<string, string> = {};
  for (const f of files) {
    if (!d.need.includes(f.id)) continue;
    const kind = f.type.startsWith("video/") ? "video" : "image";
    const begin = (await b.call("upload_begin", { name: "사진.png", type: f.type, bytes: f.bytes.byteLength, kind, purpose: "backup" })).body;
    if (!begin.ok) continue;
    const t = begin.data as { upload_id: string; put_url: string };
    e.store.browserPut(t.put_url, f.bytes, { type: f.type });
    if ((await b.call("upload_finish", t.upload_id)).body.ok) photos[f.id] = t.upload_id;
  }
  return (await b.call("backup_import", { stage: d.stage, mode, confirm: confirm ?? (await homeName(e)), photos })).body;
}
/** 다른 홈의 백업처럼(홈 번호를 바꿔 도장이 안 맞게) */
const otherHome = (p: Payload): Payload => ({ manifest: { ...p.manifest, home_id: "home-elsewhere-0001" }, data: structuredClone(p.data) });
const rowsOf = (p: Payload, t: string) => p.data[t] as Record<string, unknown>[];

/** 글 사진 한 장을 진짜로(저장소에 원본 · 보기용) — 그 글의 사진 줄 */
async function postPhoto(e: Env, postId: string, id: string, bg = "#3a6"): Promise<Uint8Array> {
  const bytes = await png(24, 18, bg);
  await e.sql`insert into app.files (id, owner_id, state, post_id, type, bytes, w, h, variants) values (${id}, ${PERSON_ID.owner}, 'post', ${postId}, 'image/png', ${bytes.byteLength}, 24, 18, '{orig,view}')`;
  await e.store.put("priv", `f/${id}/orig.png`, bytes, { type: "image/png" });
  await e.store.put("priv", `f/${id}/view.webp`, bytes, { type: "image/webp" });
  return bytes;
}
async function onePost(e: Env, where = "true"): Promise<{ id: string; board_id: string; vis: string; author_id: string | null }> {
  const [p] = (await e.sql.unsafe(`select p.id, p.board_id, p.vis, p.author_id from app.posts p join app.boards b on b.id = p.board_id where p.deleted_at is null and b.deleted_at is null and p.kind = 'posting' and ${where} order by p.id limit 1`)) as unknown as { id: string; board_id: string; vis: string; author_id: string | null }[];
  return p!;
}

/* ── 정답지 줄마다 해 보는 일 ─────────────────────────────── */

const people = (id: string): Person[] => {
  const w = SHEET.find((l) => l.id === id)!.who;
  return (Array.isArray(w) ? w : [w]) as Person[];
};

const PROBES: Record<string, () => Promise<void>> = {
  "K1-b": async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    const s = await stage(e, owner, payload);
    const pv = (await owner.call("backup_preview", { stage: s.id, file_ids: [] })).body;
    expect(pv.ok).toBe(true);
    const token = (pv.data as Pv).stage;
    const before = { posts: await n(e, "select count(*)::int n from app.posts"), autos: await n(e, "select count(*)::int n from app.auto_backups"), bk: e.store.keys("priv").filter((k) => k.startsWith("bk/")).length };
    const name = await homeName(e);
    for (const who of people("K1-b")) {
      const b = await as(e, who, who === "co" ? "except:backup" : "all");
      for (const [door, arg] of [
        ["backup_stage", { bytes: 100 }],
        ["backup_preview", { stage: s.id, file_ids: [] }],
        ["backup_import", { stage: token, mode: "replace", confirm: name, photos: {} }],
      ] as const) {
        expect((await b.call(door, arg)).body, `${who} · ${door} · 서버`).toEqual(DENY);
        if (door !== "backup_stage") expect(await fake(door, arg), `${who} · ${door} · 가짜`).toEqual(DENY);
      }
    }
    expect(await n(e, "select count(*)::int n from app.posts")).toBe(before.posts);
    expect(await n(e, "select count(*)::int n from app.auto_backups")).toBe(before.autos);
    expect(e.store.keys("priv").filter((k) => k.startsWith("bk/")).length).toBe(before.bk);
  },

  "K1-c": async () => {
    const e = await fresh();
    await makeAutoBackup(e.sql, e.store, "weekly", new Date());
    const [auto] = (await e.sql`select id from app.auto_backups`) as unknown as { id: string }[];
    const before = { posts: await n(e, "select count(*)::int n from app.posts"), autos: await n(e, "select count(*)::int n from app.auto_backups") };
    const name = await homeName(e);
    for (const who of people("K1-c")) {
      const b = await as(e, who, who === "co" ? "except:backup" : "all");
      for (const [door, arg] of [
        ["backup_restore_preview", auto!.id],
        ["backup_restore", { id: auto!.id, confirm: name }],
      ] as const) {
        const api = (await b.call(door, arg)).body;
        expect(api, `${who} · ${door} · 서버`).toEqual(DENY);
        expect(JSON.stringify(api).includes("auto-backup")).toBe(false);
        expect(await fake(door, arg), `${who} · ${door} · 가짜`).toEqual(DENY);
      }
    }
    expect(await n(e, "select count(*)::int n from app.posts")).toBe(before.posts);
    expect(await n(e, "select count(*)::int n from app.auto_backups")).toBe(before.autos);
    // 맡은 사람에게도 요약에는 언제 · 왜 · 수만(내용 · 주소 0)
    const owner = await as(e, "owner");
    const pv = (await owner.call("backup_restore_preview", auto!.id)).body;
    expect(Object.keys(pv.data as object).sort()).toEqual(["at", "kind", "trash_gone", "widen_back"]);
    expect((await owner.call("backup_restore_preview", "nope-nope-nope")).body).toEqual({ ok: false, error: "notfound" });
  },
  K4: async () => {
    const e = await fresh();
    const b = await as(e, "owner");
    const { payload } = await makeFile(e, b);
    const people0 = await e.sql`select id, role, login_id from app.members order by id`;
    const hp0 = await e.sql`select join_mode, join_q, age_on, guest_calendar, guest_dday, search_open from app.home_public`;
    const dl0 = await e.sql`select delegates from app.home_private`;
    const bad = structuredClone(payload) as Payload;
    bad.data.home = { ...(bad.data.home as object), join_mode: "open", join_q: "끼운 질문", age_on: true, guest_calendar: true, guest_dday: true, search_open: true, delegates: { members: true }, owner_id: PERSON_ID.member1 };
    bad.data.members = [{ id: "u-sneak", login_id: "sneak", nickname: "몰래", role: "owner" }];
    bad.data.member_secrets = [{ member_id: "u-sneak", pw_hash: "x".repeat(40) }];
    bad.data.authors = [...(bad.data.authors as object[]), { id: "u-sneak", login_id: "sneak", nickname: "몰래", role: "owner", pw_hash: "x" }];
    for (const r of rowsOf(bad, "posts")) Object.assign(r, { role: "owner", delegates: { all: true } });
    for (const mode of ["merge", "replace"] as const) {
      const r = await importFile(e, b, bad, mode);
      expect(r.ok, JSON.stringify(r)).toBe(true);
      expect(await e.sql`select id, role, login_id from app.members order by id`).toEqual(people0);
      expect(await e.sql`select join_mode, join_q, age_on, guest_calendar, guest_dday, search_open from app.home_public`).toEqual(hp0);
      expect(await e.sql`select delegates from app.home_private`).toEqual(dl0);
      expect(await n(e, "select count(*)::int n from app.member_secrets where member_id = 'u-sneak'")).toBe(0);
    }
    // 가짜 문도 같은 규칙
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    const fbad = structuredClone(fm.data) as { manifest: Record<string, unknown>; data: Record<string, unknown> };
    fbad.data.home = { ...(fbad.data.home as object), join_mode: "open", guest_calendar: true };
    fbad.data.members = [{ id: "u-sneak", login_id: "sneak", role: "owner" }];
    const fMembers = getDb().members.length;
    const fJoin = getDb().home_public.join_mode;
    const fr = (await fake("backup_import", { ...fbad, files: [], mode: "replace", confirm: getDb().home_public.name })) as R;
    expect(fr.ok).toBe(true);
    expect(getDb().members.length).toBe(fMembers);
    expect(getDb().home_public.join_mode).toBe(fJoin);
  },

  K5: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    expect(rowsOf(payload, "posts").some((p) => p.author_id)).toBe(true);
    const co = await as(e, "co", "only:backup");
    const pv = await preview(e, co, otherHome(payload));
    expect(pv.ok).toBe(true);
    expect((pv.data as Pv).same_home).toBe(false);
    expect((pv.data as Pv).authors_kept).toBe(false);
    expect((pv.data as Pv).link_people).toEqual([]);
    const r = await importFile(e, co, otherHome(payload), "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await n(e, "select count(*)::int n from app.posts where author_id is not null")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.comments where author_id is not null")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.memo_entries where author_id is not null")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.posts")).toBe(rowsOf(payload, "posts").length);
    // 가짜 문
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    const fp = fm.data as { manifest: Record<string, unknown>; data: Record<string, unknown> };
    fakeAs("co");
    const fr = (await fake("backup_import", { manifest: { ...fp.manifest, home_id: "home-elsewhere-0001" }, data: fp.data, files: [], mode: "replace", confirm: getDb().home_public.name })) as R;
    expect(fr.ok).toBe(true);
    expect(getDb().posts.filter((p) => p.author_id !== null).length).toBe(0);
  },

  K6: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    const p = otherHome(payload);
    const posts = rowsOf(p, "posts").slice(0, 3);
    expect(posts.length).toBe(3);
    p.data.authors = [
      { id: "x-a1", login_id: "sprout", nickname: "승인 대기" }, // 승인 대기
      { id: "x-a2", login_id: "chestnut", nickname: "멤버" }, // 승인된 멤버
      { id: "x-a3", login_id: "nobody-here", nickname: "없음" },
    ];
    for (const r of rowsOf(p, "posts")) r.author_id = null;
    posts[0]!.author_id = "x-a1";
    posts[1]!.author_id = "x-a2";
    posts[2]!.author_id = "x-a3";
    const pv = await preview(e, owner, p);
    expect((pv.data as Pv).link_people).toEqual([{ login_id: "chestnut", nickname: "멤버", posts: 1 }]);
    const r = await importFile(e, owner, p, "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const got = Object.fromEntries(((await e.sql`select id, author_id from app.posts where id = any(${posts.map((x) => x.id as string)})`) as unknown as { id: string; author_id: string | null }[]).map((x) => [x.id, x.author_id]));
    expect(got[posts[0]!.id as string]).toBeNull();
    expect(got[posts[1]!.id as string]).toBe(PERSON_ID.member1);
    expect(got[posts[2]!.id as string]).toBeNull();
    // 가짜 문
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    const fp = structuredClone(fm.data) as { manifest: Record<string, unknown>; data: Record<string, unknown> };
    fp.manifest.home_id = "home-elsewhere-0001";
    const fpv = (await fake("backup_preview", { ...fp, file_ids: [] })) as R;
    expect((fpv.data as BackupPreview).same_home).toBe(false);
    expect((fpv.data as BackupPreview).authors_kept).toBe(true);
  },

  K7: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const old = PERSON_ID.member2!;
    expect(await n(e, `select count(*)::int n from app.posts where author_id = '${old}'`)).toBeGreaterThan(0);
    const { payload } = await makeFile(e, owner);
    const pv = await preview(e, owner, payload);
    expect((pv.data as Pv).same_home).toBe(true);
    // 그 사람이 나가고 · 같은 아이디로 새 사람이 들어옴
    const [m] = (await e.sql`select login_id from app.members where id = ${old}`) as unknown as { login_id: string }[];
    await e.sql`delete from app.members where id = ${old}`;
    await e.sql`insert into app.members (id, login_id, nickname, name_key, role) values ('u-newcomer', ${m!.login_id}, '새 사람', 'newcomer-key', 'member')`;
    const r = await importFile(e, owner, payload, "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await n(e, "select count(*)::int n from app.posts where author_id = 'u-newcomer'")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.comments where author_id = 'u-newcomer'")).toBe(0);
    // 남아 있는 사람(주인)의 글은 이어져요
    expect(await n(e, `select count(*)::int n from app.posts where author_id = '${PERSON_ID.owner}'`)).toBe(rowsOf(payload, "posts").filter((p) => p.author_id === PERSON_ID.owner).length);
  },

  K8: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const p0 = await onePost(e, "p.vis = 'all'");
    await e.sql`update app.boards set view = 'member' where id = ${p0.board_id}`;
    const { payload } = await makeFile(e, owner);
    // 그 글을 지우고(영구) 게시판을 넓게 연 뒤 "더하기"
    await e.sql`delete from app.posts where id = ${p0.id}`;
    await e.sql`update app.boards set view = 'all' where id = ${p0.board_id}`;
    const r = await importFile(e, owner, payload, "merge");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect((r.data as { narrowed: number }).narrowed).toBe(1);
    const [back] = (await e.sql`select vis from app.posts where id = ${p0.id}`) as unknown as { vis: string }[];
    expect(back!.vis).toBe("member");
    // 가짜 문도 같은 규칙
    fakeAs("owner");
    const fpost = getDb().posts.find((x) => x.deleted_at === null && x.vis === "all" && getDb().boards.some((bb) => bb.id === x.board_id && bb.t === "board" && bb.deleted_at === null))!;
    mutate((db) => {
      db.boards.find((bb) => bb.id === fpost.board_id)!.view = "member";
    });
    const fm = (await fake("backup_make", {})) as R;
    mutate((db) => {
      db.posts = db.posts.filter((x) => x.id !== fpost.id);
      db.boards.find((bb) => bb.id === fpost.board_id)!.view = "all";
    });
    const fr = (await fake("backup_import", { ...(fm.data as object), files: [], mode: "merge", confirm: getDb().home_public.name })) as R;
    expect((fr.data as { narrowed: number }).narrowed).toBe(1);
    expect(getDb().posts.find((x) => x.id === fpost.id)!.vis).toBe("member");
  },

  K9: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    const bad = otherHome(payload);
    // JS 검사는 지나지만 DB의 규칙(끝나는 날이 시작보다 앞)에 걸리는 일정 하나
    rowsOf(bad, "calendar_events").push({ id: "ev-bad", name: "틀린 일정", start_day: "2030-05-02", end_day: "2030-05-01", color: 0, alarm: "off" });
    const before = await snap(e);
    const logs = await n(e, "select count(*)::int n from app.backup_log");
    const audits = await n(e, "select count(*)::int n from app.audit_log");
    const r = await importFile(e, owner, bad, "replace");
    expect(r).toEqual({ ok: false, error: "invalid", fields: ["data"] });
    sameSnap(before, await snap(e));
    expect(await n(e, "select count(*)::int n from app.files_gone")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.auto_backups where kind = 'before_import'")).toBe(1);
    expect(e.store.keys("priv").filter((k) => k.startsWith("auto-backup/")).length).toBe(1);
    expect(await n(e, "select count(*)::int n from app.backup_log")).toBe(logs);
    expect(await n(e, "select count(*)::int n from app.audit_log")).toBe(audits);
  },

  K10: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    const bad = otherHome(payload);
    const p = rowsOf(bad, "posts").find((x) => x.kind === "posting")!;
    (p.data as Record<string, unknown>).body = {
      v: 1,
      blocks: [{ t: "p", c: [{ text: "<script>alert(1)</script>", href: "javascript:alert(1)" }, { text: "누르기", href: "https://example.test/ok" }] }],
    };
    rowsOf(bad, "boards").push({ id: "bd-js", t: "link", kind: null, name: "나쁜 링크", url: "javascript:alert(1)" });
    rowsOf(bad, "link_banners").push({ id: "lb-http", name: "http", url: "http://example.test/", bc: "#000000" });
    bad.data.log_lines = [{ post_id: "x", ord: 1 }];
    bad.data.mystery = [{ a: 1 }];
    const pv = await preview(e, owner, bad);
    expect(pv.ok).toBe(true);
    expect((pv.data as Pv).skipped).toBeGreaterThanOrEqual(4);
    const r = await importFile(e, owner, bad, "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const [got] = (await e.sql`select data from app.posts where id = ${p.id as string}`) as unknown as { data: { body: { blocks: { c: { text: string; href?: string }[] }[] } } }[];
    const segs = got!.data.body.blocks[0]!.c;
    expect(segs.some((x) => x.text.includes("<script>"))).toBe(true); // 글자로만
    expect(JSON.stringify(segs).includes("javascript:")).toBe(false);
    expect(segs.some((x) => x.href === "https://example.test/ok")).toBe(true);
    expect(await n(e, "select count(*)::int n from app.boards where id = 'bd-js'")).toBe(0);
    expect(await n(e, "select count(*)::int n from app.link_banners where id = 'lb-http'")).toBe(0);
    // 틀린 겉봉 · JSON이 아님 · 부풀린 압축 · 너무 큰 묶음 — 거절
    expect(await preview(e, owner, { ...payload, manifest: { ...payload.manifest, magic: "NOPE" } })).toEqual({ ok: false, error: "invalid", fields: ["manifest"] });
    const notJson = await stage(e, owner, new Uint8Array(gzipSync(Buffer.from("{not json"))));
    expect((await owner.call("backup_preview", { stage: notJson.id, file_ids: [] })).body).toEqual({ ok: false, error: "invalid", fields: ["data"] });
    const bomb = gzipSync(Buffer.alloc(4_000_000, 0x20));
    expect(bomb.byteLength).toBeLessThan(10_000);
    expect(unpackJson(bomb, 1_000_000)).toBeNull(); // 푼 크기가 끝을 넘으면 멈춰요
    expect((await owner.call("backup_stage", { bytes: BACKUP_PART.gzBytes + 1 })).body).toEqual({ ok: false, error: "blocked", reason: "too_big" });
    // 가짜 문: 틀린 겉봉은 거절
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    const fd = fm.data as { manifest: Record<string, unknown>; data: unknown };
    expect(await fake("backup_preview", { manifest: { ...fd.manifest, magic: "NOPE" }, data: fd.data })).toEqual({ ok: false, error: "invalid", fields: ["manifest"] });
  },

  K13: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    // 홈 번호는 그대로 · 도장만 없음 / 틀림 / 자료를 한 글자 바꿈
    const noSeal = { manifest: { ...payload.manifest, seal: "" }, data: payload.data };
    const wrong = { manifest: { ...payload.manifest, seal: "0".repeat(64) }, data: payload.data };
    const touched = structuredClone(payload);
    (rowsOf(touched, "posts")[0] as Record<string, unknown>).title = "바꾼 제목";
    for (const p of [noSeal, wrong, touched]) {
      const pv = await preview(e, owner, p);
      expect(pv.ok).toBe(true);
      expect((pv.data as Pv).same_home).toBe(false);
    }
    expect(((await preview(e, owner, payload)).data as Pv).same_home).toBe(true);
    // 공동 작성자가 꾸민 파일을 가져오면 글쓴이가 아무에게도 안 이어져요
    const co = await as(e, "co", "only:backup");
    const r = await importFile(e, co, touched, "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await n(e, "select count(*)::int n from app.posts where author_id is not null")).toBe(0);
    // 가짜 문
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    const fd = fm.data as { manifest: Record<string, unknown>; data: unknown };
    const fpv = (await fake("backup_preview", { manifest: { ...fd.manifest, seal: "0".repeat(64) }, data: fd.data, file_ids: [] })) as R;
    expect((fpv.data as BackupPreview).same_home).toBe(false);
  },

  K14: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const mine = await onePost(e, "p.vis = 'all'");
    // 남의 비공개 글의 사진 · 쓰던 글 사진 · 남의 떠도는 사진(이 홈에 이미 있는 번호)
    const [priv] = (await e.sql`select p.id from app.posts p where p.vis = 'private' and p.author_id <> ${PERSON_ID.owner} and p.deleted_at is null limit 1`) as unknown as { id: string }[];
    const privPost = priv?.id ?? (await onePost(e)).id;
    if (!priv) await e.sql`update app.posts set vis = 'private', author_id = ${PERSON_ID.member1} where id = ${privPost}`;
    await postPhoto(e, privPost, "f-victim");
    await e.sql`insert into app.files (id, owner_id, state, type, bytes, variants) values ('f-loose-m2', ${PERSON_ID.member2}, 'temp', 'image/png', 3, '{orig}')`;
    await e.store.put("priv", "f/f-loose-m2/orig.png", new Uint8Array([1, 2, 3]), { type: "image/png" });
    const { payload } = await makeFile(e, owner);
    const bad = otherHome(payload);
    const files = rowsOf(bad, "files");
    const base = { state: "post", post_id: mine.id, type: "image/png", bytes: 3, w: 1, h: 1, variants: ["orig"], name: "x" };
    files.push({ ...base, id: "f-victim" }, { ...base, id: "f-loose-m2" }, { ...base, id: "../auto-backup/x" }, { ...base, id: "tmp" , state: "temp" }, { ...base, id: "f-ghost" });
    const p = rowsOf(bad, "posts").find((x) => x.id === mine.id)!;
    p.cover = { file: "f-victim" };
    // 이미 있는 남의 비공개 글에 새 사진을 붙이려는 줄(그 글 줄도 같이 넣어 둠) — 사진을 올려도 안 붙어요
    if (!rowsOf(bad, "posts").some((x) => x.id === privPost)) rowsOf(bad, "posts").push({ ...p, id: privPost, cover: null });
    files.push({ ...base, id: "f-plant", post_id: privPost });
    const plant = await png(10, 10, "#a33");
    (bad.manifest.files as unknown[]) = [{ id: "f-plant", path: "files/f-plant.png", type: "image/png", bytes: plant.byteLength, sha256: await sha(plant) }];
    const r = await importFile(e, owner, bad, "merge", [{ id: "f-plant", path: "files/f-plant.png", type: "image/png", bytes: plant }]);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect((r.data as { missing_photos: number }).missing_photos).toBeGreaterThanOrEqual(3);
    // 남의 사진 · 떠도는 사진은 제자리 그대로 · 이상한 자리의 줄 0
    expect(await e.sql`select post_id, state, owner_id from app.files where id = 'f-victim'`).toEqual([{ post_id: privPost, state: "post", owner_id: PERSON_ID.owner }]);
    expect(await e.sql`select state, owner_id from app.files where id = 'f-loose-m2'`).toEqual([{ state: "temp", owner_id: PERSON_ID.member2 }]);
    expect(await n(e, "select count(*)::int n from app.files where id in ('../auto-backup/x', 'tmp', 'f-ghost', 'f-plant')")).toBe(0);
    expect(await e.sql`select id from app.files where post_id = ${privPost} order by id`).toEqual([{ id: "f-victim" }]);
    // 그 글을 볼 수 있는 손님 · 멤버에게 남의 사진 주소 0
    for (const who of ["guest", "member2"] as Person[]) {
      const b = await as(e, who);
      expect((await b.call("file_url", { file: "f-victim" })).body.ok, who).toBe(false);
    }
    // 바꾸기도 같아요(그 번호의 줄은 백업 쪽이 빠짐)
    const r2 = await importFile(e, owner, bad, "replace");
    expect(r2.ok, JSON.stringify(r2)).toBe(true);
    expect(await n(e, "select count(*)::int n from app.files where id = 'f-victim' and post_id = '" + mine.id + "'")).toBe(0);
  },

  R22: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    const backupPosts = new Set(rowsOf(payload, "posts").map((x) => x.id as string));
    const target = await onePost(e, "b.write = 'member'");
    const member = await as(e, "member1");
    // 바꾸기와 글쓰기를 같은 때에 여러 번
    for (let i = 0; i < 3; i++) {
      const [imp, w] = await Promise.all([
        importFile(e, owner, payload, "replace"),
        member.call("post_create", { board_id: target.board_id, title: `같은 때 ${i}`, body: "본문", vis: "all" }),
      ]);
      expect(imp.ok, JSON.stringify(imp)).toBe(true);
      expect(w.status).toBe(200);
      const ids = ((await e.sql`select id from app.posts`) as unknown as { id: string }[]).map((x) => x.id);
      // 백업의 글은 다 있고, 그 밖의 글은 같은 때 쓴 글(다 쓰였거나 · 안 쓰였거나)뿐
      for (const id of backupPosts) expect(ids.includes(id)).toBe(true);
      const extra = ids.filter((id) => !backupPosts.has(id));
      expect(extra.length).toBeLessThanOrEqual(1);
      if (extra.length) expect(w.body.ok).toBe(true);
      expect(await n(e, "select count(*)::int n from app.posts p where not exists (select 1 from app.boards b where b.id = p.board_id)")).toBe(0);
    }
  },

  "G18-b": async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const { payload } = await makeFile(e, owner);
    // 백업 뒤에 쓴 글을 가리키는 알림 → 바꾸면 그 글과 함께 사라져요
    const p = await onePost(e);
    await e.sql`insert into app.posts (id, board_id, kind, author_id, title, vis) values ('p-after', ${p.board_id}, 'posting', ${PERSON_ID.member1}, '나중 글', 'all')`;
    await e.sql`insert into app.notifications (id, to_id, kind, ref_kind, ref_id, group_key) values ('n-after', ${PERSON_ID.owner}, 'comment', 'post', 'p-after', 'post:p-after:comments')`;
    await e.sql`delete from app.notifications where kind = 'co_backup'`;
    const before = await n(e, "select count(*)::int n from app.notifications");
    const co = await as(e, "co", "all");
    const r = await importFile(e, co, payload, "replace");
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await n(e, "select count(*)::int n from app.notifications where id = 'n-after'")).toBe(0);
    const made = (await e.sql`select to_id, kind, what from app.notifications where kind = 'co_backup'`) as unknown as Record<string, unknown>[];
    expect(made).toEqual([{ to_id: PERSON_ID.owner, kind: "co_backup", what: "import" }]);
    expect(await n(e, "select count(*)::int n from app.notifications")).toBeLessThanOrEqual(before); // 늘어난 것은 주인에게 한 줄뿐(사라진 글을 가리키던 것은 빠짐)
    expect(await n(e, "select count(*)::int n from app.notifications x where x.ref_kind = 'post' and not exists (select 1 from app.posts p where p.id = x.ref_id)")).toBe(0);
    // 주인이 하면 알림 0 · 되돌리기도
    const owner2 = await as(e, "owner");
    const r2 = await importFile(e, owner2, payload, "merge");
    expect(r2.ok).toBe(true);
    expect(await n(e, "select count(*)::int n from app.notifications where kind = 'co_backup'")).toBe(1);
    // 가짜 문
    fakeAs("owner");
    const fm = (await fake("backup_make", {})) as R;
    fakeAs("co");
    const fn0 = getDb().notifications.length;
    const fco0 = getDb().notifications.filter((x) => x.kind === "co_backup").length;
    expect(((await fake("backup_import", { ...(fm.data as object), files: [], mode: "merge", confirm: getDb().home_public.name })) as R).ok).toBe(true);
    expect(getDb().notifications.length - fn0).toBe(1);
    expect(getDb().notifications.filter((x) => x.kind === "co_backup").length - fco0).toBe(1);
  },

  Z45: async () => {
    const e = await fresh();
    for (const who of ["guest", "member1", "co"] as Person[]) {
      const b = await as(e, who, who === "co" ? "except:backup" : "all");
      expect((await b.call("backup_stage", { bytes: 100 })).body, who).toEqual(DENY);
    }
    const owner = await as(e, "owner");
    const ok = (await owner.call("backup_stage", { bytes: 100 })).body;
    expect(ok.ok).toBe(true);
    expect((ok.data as { put_url: string }).put_url).toMatch(/#t=application%2Fgzip$/);
    expect((await owner.call("backup_stage", { bytes: 0 })).body).toEqual({ ok: false, error: "invalid", fields: ["bytes"] });
    const { payload } = await makeFile(e, owner);
    // 남의 통과표 · 바꿔 치운 파일 · 지난 통과표
    const s = await stage(e, owner, payload);
    const pv = (await owner.call("backup_preview", { stage: s.id, file_ids: [] })).body;
    const token = (pv.data as Pv).stage;
    const name = await homeName(e);
    const co = await as(e, "co", "all");
    expect((await co.call("backup_import", { stage: token, mode: "merge", confirm: name, photos: {} })).body).toEqual({ ok: false, error: "invalid", fields: ["file"] });
    const owner2 = await as(e, "owner");
    const swapped = structuredClone(payload);
    rowsOf(swapped, "posts")[0]!.title = "바꿔 치움";
    e.store.objects.set(`priv/bk/in-${s.id}.json.gz`, { bytes: new Uint8Array(gzipSync(Buffer.from(JSON.stringify(swapped)))), type: "application/gzip" });
    expect((await owner2.call("backup_import", { stage: token, mode: "merge", confirm: name, photos: {} })).body).toEqual({ ok: false, error: "invalid", fields: ["file"] });
    expect(await n(e, "select count(*)::int n from app.auto_backups")).toBe(0);
    const key = "k".repeat(43);
    const t = stageToken(key, s.id, "a".repeat(64), "u-x", new Date(0));
    expect(readStageToken(key, t, "u-x", new Date(1000))).toEqual({ id: s.id, sha: "a".repeat(64) });
    expect(readStageToken(key, t, "u-y", new Date(1000))).toBeNull();
    expect(readStageToken(key, t, "u-x", new Date(61 * 60_000))).toBeNull();
    expect(readStageToken(key, `${t}x`, "u-x", new Date(1000))).toBeNull();
    // 홈 이름을 안 맞게 쓰면 거절(자동 백업도 안 만듦)
    expect((await owner2.call("backup_import", { stage: token, mode: "merge", confirm: "다른 이름", photos: {} })).body).toEqual({ ok: false, error: "invalid", fields: ["confirm"] });
  },

  Z46: async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const p = await onePost(e);
    await postPhoto(e, p.id, "f-keepme");
    await makeAutoBackup(e.sql, e.store, "weekly", new Date());
    const [auto] = (await e.sql`select id from app.auto_backups`) as unknown as { id: string }[];
    const before = await snap(e);
    // 다른 홈의 작은 백업으로 바꾸기 → 사진 줄은 빠지지만 저장소의 파일은 남아요
    const { payload } = await makeFile(e, owner);
    const tiny = otherHome(payload);
    for (const t of BACKUP_TABLES_SERVER) if (t !== "themes") tiny.data[t] = [];
    expect((await importFile(e, owner, tiny, "replace")).ok).toBe(true);
    expect(await n(e, "select count(*)::int n from app.files where id = 'f-keepme'")).toBe(0);
    expect(await e.sql`select state from app.files_gone where id = 'f-keepme'`).toEqual([{ state: "post" }]);
    expect(e.store.objects.has("priv/f/f-keepme/orig.png")).toBe(true);
    // 날마다 도는 떠도는 파일 정리도 안 지워요(2시간이 지나도)
    for (const k of e.store.objects.keys()) e.store.objects.get(k)!.at = new Date(Date.now() - 5 * 3600_000);
    await stepFiles({ db: e.sql, store: () => e.store, origin: "https://home.test", now: new Date(), log: () => {} });
    expect(e.store.objects.has("priv/f/f-keepme/orig.png")).toBe(true);
    // 되돌리면 사진이 그대로 돌아와요
    expect((await owner.call("backup_restore", { id: auto!.id, confirm: await homeName(e) })).body.ok).toBe(true);
    sameSnap(before, await snap(e));
    expect(await n(e, "select count(*)::int n from app.files_gone where id = 'f-keepme'")).toBe(0);
    const u = (await owner.call("file_url", { file: "f-keepme" })).body;
    expect(u.ok).toBe(true);
    // 다시 바꾼 뒤 TRASH_DAYS가 지나면 날마다 도는 일이 저장소에서도 지워요
    expect((await importFile(e, owner, tiny, "replace")).ok).toBe(true);
    await stepFiles({ db: e.sql, store: () => e.store, origin: "https://home.test", now: new Date(Date.now() + (TRASH_DAYS + 1) * 86_400_000), log: () => {} });
    expect(await n(e, "select count(*)::int n from app.files_gone")).toBe(0);
    expect(e.store.objects.has("priv/f/f-keepme/orig.png")).toBe(false);
    // 빠진 자리 목록은 누구로 내려가 읽어도 0(권한 없음)
    await expect(
      e.sql.begin(async (tx) => {
        await tx`set local role app_reader`;
        return tx`select count(*) from app.files_gone`;
      }),
    ).rejects.toThrow();
  },

  Z47: async () => {
    const e = await fresh();
    const bytes = await png();
    const begin = (who: Browser) => who.call("upload_begin", { name: "a.png", type: "image/png", bytes: bytes.byteLength, kind: "image", purpose: "backup" });
    for (const who of ["member1", "co"] as Person[]) {
      const b = await as(e, who, who === "co" ? "except:backup" : "all");
      expect((await begin(b)).body, who).toEqual(DENY);
      // 평소 올리기는 그대로 돼요
      expect((await b.call("upload_begin", { name: "a.png", type: "image/png", bytes: bytes.byteLength, kind: "image" })).body.ok, who).toBe(true);
    }
    // 평소 한도를 다 쓴 주인도 백업 사진은 올릴 수 있어요
    const owner = await as(e, "owner");
    await e.sql`insert into app.files (id, owner_id, state, type, bytes, created_at) select 'q-' || g, ${PERSON_ID.owner}, 'temp', 'image/png', 1, now() from generate_series(1, ${UPLOAD_QUOTA.dayFiles}) g`;
    expect((await owner.call("upload_begin", { name: "a.png", type: "image/png", bytes: bytes.byteLength, kind: "image" })).body).toEqual({ ok: false, error: "blocked", reason: "quota" });
    expect((await begin(owner)).body.ok).toBe(true);
  },
};

describe.skipIf(!ADMIN)("정답지 — B15 ②(가져오기 · 되돌리기)", () => {
  const lines = SHEET.filter((l) => B15_PART2.includes(l.id));
  it("B15 ②의 줄마다 해 보는 일이 있어요 · 줄은 모두 B15에 켜져 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual([...B15_PART2].sort());
    expect(lines.map((l) => l.id).sort()).toEqual([...B15_PART2].sort());
    for (const l of lines) expect(l.since).toBe("B15");
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!(), 60_000);
});

/* ── 복원 리허설(25 문서 6장 B15 · CLAUDE.md 9장) ───────────── */

describe.skipIf(!ADMIN)("복원 리허설 — 백업 → 자료 지움 → 되돌림 → 그대로", () => {
  it("백업 표 목록이 자료 묶음 읽기(snapshot.mjs)와 같아요", () => {
    expect([...BACKUP_TABLES_SERVER]).toEqual([...SNAPSHOT_TABLES]);
  });

  it("① 자동 백업으로 되돌리기: 지운 글 · 게시판 · 테마 · 사진이 그대로 돌아와요(관리 기록 · 백업 기록 · 되돌리기 직전 백업)", async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const p = await onePost(e);
    await postPhoto(e, p.id, "f-r1");
    await makeAutoBackup(e.sql, e.store, "weekly", new Date());
    const [auto] = (await e.sql`select id from app.auto_backups`) as unknown as { id: string }[];
    const before = await snap(e);
    // 자료 지움: 게시판 하나 · 글 하나를 휴지통으로(사진 줄은 휴지통의 글에 그대로) · 일정 전부 · 대표 말고 테마 전부 · 홈 이름
    const [board] = (await e.sql`select id from app.boards where t = 'board' and deleted_at is null and id <> ${p.board_id} order by id limit 1`) as unknown as { id: string }[];
    await e.sql`update app.boards set deleted_at = now(), deleted_by = ${PERSON_ID.owner} where id = ${board!.id}`;
    await e.sql`update app.posts set deleted_at = now(), deleted_by = ${PERSON_ID.owner} where id = ${p.id}`;
    await e.sql`delete from app.calendar_events`;
    await e.sql`delete from app.themes where id <> (select main_theme from app.home_public)`;
    await e.sql`update app.home_public set name = '바뀐 이름'`;
    expect(await snap(e)).not.toBe(before);
    const pv = (await owner.call("backup_restore_preview", auto!.id)).body;
    expect(pv.ok).toBe(true);
    expect(Object.keys(pv.data as object).sort()).toEqual(["at", "kind", "trash_gone", "widen_back"]);
    const r = (await owner.call("backup_restore", { id: auto!.id, confirm: "바뀐 이름" })).body;
    expect(r.ok, JSON.stringify(r)).toBe(true);
    sameSnap(before, await snap(e));
    expect(e.store.objects.has("priv/f/f-r1/orig.png")).toBe(true);
    // 기록: 백업 기록 한 줄 · 관리 기록 한 줄 · 되돌리기 직전 자동 백업 하나
    expect(await e.sql`select what from app.backup_log where what = 'restore'`).toEqual([{ what: "restore" }]);
    expect(await e.sql`select action, meta from app.audit_log where action = 'backup.restore'`).toEqual([{ action: "backup.restore", meta: { kind: "weekly" } }]);
    expect(await n(e, "select count(*)::int n from app.auto_backups where kind = 'before_import'")).toBe(1);
    // 되돌린 것도 되돌릴 수 있어요(되돌리기 직전 백업으로)
    const [undo] = (await e.sql`select id from app.auto_backups where kind = 'before_import'`) as unknown as { id: string }[];
    expect((await owner.call("backup_restore", { id: undo!.id, confirm: await homeName(e) })).body.ok).toBe(true);
    expect(await n(e, "select count(*)::int n from app.calendar_events")).toBe(0);
  });

  it("② 내려받은 백업 파일로 되돌리기(같은 홈): 다른 백업으로 바꾼 뒤 · 사진 원본까지 그대로", async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const p = await onePost(e);
    const bytes = await postPhoto(e, p.id, "f-r2");
    const { payload, files } = await makeFile(e, owner, true);
    expect(files.map((f) => f.id)).toContain("f-r2");
    const before = await snap(e);
    // 다른 홈의 작은 백업으로 통째로 바꿈(자료 지움)
    const tiny = otherHome(payload);
    for (const t of BACKUP_TABLES_SERVER) if (t !== "themes") tiny.data[t] = [];
    expect((await importFile(e, owner, tiny, "replace")).ok).toBe(true);
    expect(await n(e, "select count(*)::int n from app.posts")).toBe(0);
    // 같은 홈의 파일로 되돌림 — 사진은 저장소에 남아 있어서 다시 안 올려요(need 0)
    const pv = await preview(e, owner, payload, files.map((f) => f.id));
    expect((pv.data as Pv).same_home).toBe(true);
    expect((pv.data as Pv).need).toEqual([]);
    expect((pv.data as Pv).missing_photos).toBe(0);
    const r = await importFile(e, owner, payload, "replace", files);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    sameSnap(before, await snap(e));
    expect(e.store.objects.get("priv/f/f-r2/orig.png")!.bytes).toEqual(bytes);
    expect(await e.sql`select what from app.backup_log where what like 'import_%' order by at`).toEqual([{ what: "import_replace" }, { what: "import_replace" }]);
  });

  it("③ 새 홈(다른 DB)에 옮기기: 다른 홈의 백업 + 사진 원본을 올려 받음 — 글 · 사진이 보이고 사진은 새 번호로", async () => {
    const e1 = await fresh();
    const owner1 = await as(e1, "owner");
    const p = await onePost(e1, "p.vis = 'all'");
    const bytes = await postPhoto(e1, p.id, "f-move");
    await e1.sql`update app.posts set cover = ${e1.sql.json({ file: "f-move" })} where id = ${p.id}`;
    const { payload, files } = await makeFile(e1, owner1, true);
    const n1 = { posts: await n(e1, "select count(*)::int n from app.posts p join app.boards b on b.id = p.board_id where p.deleted_at is null and b.deleted_at is null") };
    await e1.sql.end();
    await root!.unsafe(`drop database if exists ${e1.name} with (force)`);
    env = null;
    // 다른 홈(새 DB · 홈 번호가 다름)
    const e2 = await fresh();
    await e2.sql`update app.home_private set home_id = 'home-new-0002'`;
    await e2.sql`delete from app.files where id = 'f-move'`;
    const owner2 = await as(e2, "owner");
    const pv = await preview(e2, owner2, payload, files.map((f) => f.id));
    expect((pv.data as Pv).same_home).toBe(false);
    expect((pv.data as Pv).need).toContain("f-move");
    const r = await importFile(e2, owner2, payload, "replace", files);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(await n(e2, "select count(*)::int n from app.posts")).toBe(n1.posts);
    // 사진은 내가 막 올린 파일 번호로 이어지고 · 글의 표지도 그 번호를 가리켜요
    const [cov] = (await e2.sql`select cover from app.posts where id = ${p.id}`) as unknown as { cover: { file: string } }[];
    expect(cov!.cover.file).not.toBe("f-move");
    const [f] = (await e2.sql`select state, post_id, owner_id from app.files where id = ${cov!.cover.file}`) as unknown as Record<string, unknown>[];
    expect(f).toEqual({ state: "post", post_id: p.id, owner_id: PERSON_ID.owner });
    const got = e2.store.objects.get(`priv/f/${cov!.cover.file}/orig.png`);
    expect(got).toBeTruthy();
    expect(got!.bytes.byteLength).toBeGreaterThan(0);
    void bytes;
    const guest = await as(e2, "guest");
    expect((await guest.call("file_url", cov!.cover)).body.ok).toBe(true);
  });
});

/* ── 브라우저 쪽 문(lib/data/server/backup.ts)으로 끝까지 ─────────── */

/** 브라우저 흉내: 문 길(fetch /api/door/…)은 그 브라우저의 서버 문으로 · 저장소 주소(fetch GET · XHR PUT)는 메모리 저장소로 */
function wireBrowser(e: Env, b: Browser): () => void {
  const g = globalThis as unknown as { fetch: typeof fetch; XMLHttpRequest?: unknown };
  const before = { fetch: g.fetch, xhr: g.XMLHttpRequest };
  g.fetch = (async (url: string, init?: RequestInit) => {
    if (url.startsWith("/api/door/")) {
      const name = decodeURIComponent(url.slice("/api/door/".length));
      const args = (JSON.parse(String(init?.body ?? "{}")) as { args: unknown[] }).args;
      const r = await b.call(name, ...args);
      return new Response(JSON.stringify(r.body), { status: r.status, headers: { "content-type": "application/json" } });
    }
    const got = e.store.browserGet(url);
    return new Response(got.bytes ? (got.bytes as BodyInit) : null, { status: got.status });
  }) as typeof fetch;
  class Xhr {
    status = 0;
    upload: { onprogress: unknown } = { onprogress: null };
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    private url = "";
    private type = "";
    open(_m: string, url: string) {
      this.url = url;
    }
    setRequestHeader(k: string, v: string) {
      if (k.toLowerCase() === "content-type") this.type = v;
    }
    send(body: Blob) {
      void body.arrayBuffer().then((buf) => {
        this.status = e.store.browserPut(this.url, new Uint8Array(buf), { type: this.type || body.type });
        this.onload?.();
      });
    }
  }
  g.XMLHttpRequest = Xhr;
  return () => {
    g.fetch = before.fetch;
    g.XMLHttpRequest = before.xhr;
  };
}

describe.skipIf(!ADMIN)("브라우저 쪽 문 — 화면이 부르는 그대로(눌러 담기 · 임시 자리 · 사진 한 장씩)", () => {
  it("만들기 → 다른 홈으로 바꾸기 → 내려받은 파일로 되돌리기(사진은 다시 안 올림) · 겉봉과 지문이 다른 사진은 안 올림", async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const p = await onePost(e);
    await postPhoto(e, p.id, "f-wire");
    const undo = wireBrowser(e, owner);
    try {
      const made = await serverDoors.backup_make({ photos: true });
      expect(made.ok).toBe(true);
      const m = made.ok ? made.data : null!;
      expect(m.files.map((f) => f.id)).toContain("f-wire");
      const before = await snap(e);
      const name = await homeName(e);
      // 다른 홈의 작은 백업으로 바꿈
      const tinyData = structuredClone(m.data) as Record<string, unknown>;
      for (const t of BACKUP_TABLES_SERVER) if (t !== "themes") tinyData[t] = [];
      const tiny = { manifest: { ...m.manifest, home_id: "home-elsewhere-0001", files: [] }, data: tinyData, files: [] };
      expect((await serverDoors.backup_preview({ ...tiny, file_ids: [] })).ok).toBe(true);
      expect((await serverDoors.backup_import({ ...tiny, mode: "replace", confirm: name })).ok).toBe(true);
      // 내려받은 파일(같은 홈)로 되돌림 — 요약 → 가져오기(통과표를 다시 쓰고 · 사진은 저장소에 남아 있어 안 올림)
      const pv = await serverDoors.backup_preview({ manifest: m.manifest, data: m.data, file_ids: m.files.map((f) => f.id) });
      expect(pv.ok && pv.data.same_home).toBe(true);
      expect(pv.ok && Object.keys(pv.data).includes("stage")).toBe(false); // 화면에는 가짜 문과 같은 모양만
      const uploadsBefore = await n(e, "select count(*)::int n from app.files where state = 'temp'");
      const r = await serverDoors.backup_import({ manifest: m.manifest, data: m.data, files: m.files, mode: "replace", confirm: name });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      sameSnap(before, await snap(e));
      expect(await n(e, "select count(*)::int n from app.files where state = 'temp'")).toBe(uploadsBefore);
      // 새 홈처럼(홈 번호가 다름 · 사진 줄 없음): 사진을 한 장씩 올려 받음 · 지문이 틀린 사진은 안 올림
      await e.sql`update app.home_private set home_id = 'home-new-0002'`;
      await e.sql`delete from app.files where id = 'f-wire'`;
      await e.sql`delete from app.files_gone`;
      const bad = { ...m, files: m.files.map((f) => ({ ...f, bytes: f.bytes.slice().reverse() })) };
      const r2 = await serverDoors.backup_import({ manifest: bad.manifest, data: bad.data, files: bad.files, mode: "replace", confirm: name });
      expect(r2.ok && r2.data.missing_photos).toBeGreaterThanOrEqual(1);
      expect(await n(e, "select count(*)::int n from app.files where owner_id = 'u-owner' and state = 'post' and post_id = '" + p.id + "'")).toBe(0);
      const r3 = await serverDoors.backup_import({ manifest: m.manifest, data: m.data, files: m.files, mode: "replace", confirm: name });
      expect(r3.ok, JSON.stringify(r3)).toBe(true);
      expect(await n(e, `select count(*)::int n from app.files where state = 'post' and post_id = '${p.id}' and owner_id = '${PERSON_ID.owner}'`)).toBe(1);
      // 자동 백업 목록 · 되돌리기도 같은 길
      const [auto] = (await e.sql`select id from app.auto_backups where kind = 'before_import' order by at desc limit 1`) as unknown as { id: string }[];
      expect((await serverDoors.backup_restore_preview(auto!.id)).ok).toBe(true);
    } finally {
      undo();
    }
  });
});

/* ── 실험 21 · 23 — 큰 홈의 백업 주고받기 ───────────────────── */

describe.skipIf(!ADMIN)("실험 21 · 23 — 글 1,000개 · 로그 3만 줄 홈의 백업 크기 · 시간 · 예산", () => {
  it("만들기 · 눌러 담기 · 요약 · 바꾸기 · 되돌리기(숫자만 찍어요)", async () => {
    const e = await fresh();
    const owner = await as(e, "owner");
    const [bd] = (await e.sql`select id from app.boards where t = 'board' and kind = 'posting' and deleted_at is null order by id limit 1`) as unknown as { id: string }[];
    const [sb] = (await e.sql`select id from app.boards where t = 'board' and kind = 'session' and deleted_at is null order by id limit 1`) as unknown as { id: string }[];
    // 글자는 무작위 한글(같은 글자를 되풀이하면 눌러 담기가 너무 잘 돼서 — 실제 글에 가깝게 · 글 하나 약 300자)
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const words = (k: number) => Array.from({ length: k }, () => Array.from({ length: 1 + Math.floor(rnd() * 4) }, () => String.fromCharCode(0xac00 + Math.floor(rnd() * 2350))).join("")).join(" ");
    const posts = Array.from({ length: 1000 }, (_, g) => {
      const text = words(100);
      return { id: `big-${g}`, board_id: bd!.id, kind: "posting", author_id: PERSON_ID.owner, title: `큰 홈 글 ${g}`, vis: "all", search_text: text, data: { body: { v: 1, blocks: [{ t: "p", c: [{ text }] }] } } };
    });
    await e.sql`insert into app.posts (id, board_id, kind, author_id, title, vis, search_text, data) select id, board_id, kind, author_id, title, vis, search_text, data from jsonb_populate_recordset(null::app.posts, ${e.sql.json(posts as never)})`;
    // 로그 25개 × 1,200줄 = 3만 줄(묶음 300줄 · D10-B9) · 한 줄 약 30자
    const line = (i: number) => ({ ord: i, at: null, tab: i % 5 === 0 ? "chat" : "main", who: `화자${i % 7}`, kind: "say", text: words(10) });
    for (let s = 0; s < 25; s++) {
      const pid = `biglog-${s}`;
      await e.sql`insert into app.posts (id, board_id, kind, author_id, title, vis) values (${pid}, ${sb!.id}, 'session', ${PERSON_ID.owner}, ${"로그 " + s}, 'all')`;
      await e.sql`insert into app.log_heads (post_id, rev, total, names) values (${pid}, 'r1', 1200, '{}')`;
      for (let c = 0; c < 4; c++) {
        const lines = Array.from({ length: 300 }, (_, k) => line(c * 300 + k));
        await e.sql`insert into app.log_chunks (post_id, tab, no, first_ord, last_ord, n, bytes, lines) values (${pid}, 'main', ${c}, ${c * 300}, ${c * 300 + 299}, 300, ${JSON.stringify(lines).length}, ${e.sql.json(lines as never)})`;
      }
    }
    const out: string[] = [];
    const mb = (x: number) => `${(x / 1024 / 1024).toFixed(2)}MB`;
    let t0 = performance.now();
    const { payload } = await makeFile(e, owner);
    out.push(`만들기 ${(performance.now() - t0).toFixed(0)}ms`);
    const json = JSON.stringify(payload);
    t0 = performance.now();
    const gz = gzipSync(Buffer.from(json));
    out.push(`자료 묶음 ${mb(json.length)} → 눌러 담기 ${mb(gz.byteLength)}(${(performance.now() - t0).toFixed(0)}ms)`);
    expect(gz.byteLength).toBeLessThan(BACKUP_PART.gzBytes);
    metering = doorMeter();
    t0 = performance.now();
    const pv = await preview(e, owner, payload);
    out.push(`요약 ${(performance.now() - t0).toFixed(0)}ms`);
    expect(pv.ok).toBe(true);
    const m1 = metering.used;
    out.push(`요약 문 호출 ${m1.calls}번 · DB에서 ${(m1.dbBytes / KB).toFixed(1)}KB · 브라우저로 ${(m1.outBytes / KB).toFixed(1)}KB`);
    metering = null;
    t0 = performance.now();
    const r = await importFile(e, owner, otherHome(payload), "replace");
    out.push(`바꾸기(다른 홈 — 다듬기 전부) ${(performance.now() - t0).toFixed(0)}ms`);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    const [auto] = (await e.sql`select id, bytes from app.auto_backups where kind = 'before_import'`) as unknown as { id: string; bytes: number }[];
    out.push(`가져오기 직전 자동 백업 ${mb(Number(auto!.bytes))}`);
    t0 = performance.now();
    const rr = (await owner.call("backup_restore", { id: auto!.id, confirm: await homeName(e) })).body;
    out.push(`되돌리기 ${(performance.now() - t0).toFixed(0)}ms`);
    expect(rr.ok).toBe(true);
    expect(await n(e, "select count(*)::int n from app.log_chunks where post_id like 'biglog-%'")).toBe(100);
    console.log(`[실험 21 · 23] ${out.join(" · ")}`);
  }, 180_000);
});
