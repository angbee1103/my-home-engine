import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import postgres, { type Sql } from "postgres";
import { afterAll, afterEach, beforeAll, describe, expect, inject, it } from "vitest";
import { DELEGATE_KEYS, DELEGATE_KEYS_V1 } from "@/lib/config/keys";
import * as fakeDoors from "@/lib/data/fake";
import { FAKE_LOGIN_PASSWORD, FAKE_POST_PASSWORD } from "@/lib/data/fake/seed";
import { _resetAllForTests, mutate, setSession } from "@/lib/data/fake/store";
import { errorInfoText } from "@/lib/shell/errorInfo";
import { DOORS } from "@/lib/server/doors";
import { DOOR_BATCH } from "@/lib/config/limits";
import { READ_DOORS } from "@/lib/data/server/remote";
import { handleBatchRequest, handleDoorRequest } from "@/lib/server/handle";
import { _setHashCostForTests } from "@/lib/server/password";
import { _setPushTransportForTests } from "@/lib/server/push/send";
import { SESSION_COOKIE, resolveWho } from "@/lib/server/session";
import { _setStorageForTests } from "@/lib/server/storage";
import { applyMigrations } from "../../db/runner.mjs";
import { DONE, LINE_PLAN } from "../access/plan";
import { SHEET } from "../access/sheet";
import type { Person } from "../access/types";
import { PEOPLE } from "../access/types";
import { PERSON_ID } from "../seed/people";
import { SEED_HASH_LOGN, delegatesOf, seedDb } from "../seed/seedDb";
import { seedPlay } from "../seed/playSeed";
import { seedWorlds } from "../seed/worldSeed";
import { LOGIN, type R } from "./browser";
import { ROOT } from "./helpers";
import { memoryStore } from "./memStore";

/**
 * 정답지 — B16(마무리 점검)의 두 줄 + 전체 훑기.
 *
 * - **B11**: 모든 표 · 모든 응답(사람 열 명 × 읽기 문 전부 × 시험 자료의 번호 전부 + 쓰기 문에 틀린 값) · 오류 정보 복사에
 *   계정 비밀번호 · 글 비밀번호(그대로) · 비밀번호의 지문 · 서버 열쇠 · 로그인 표시의 지문 · 세는 열쇠 · 접속한 곳(IP 그대로) 0.
 * - **S12**: 문 167개 전부에 틀린 값 · 이상한 값을 보내도 답은 정해진 모양(`Result` · 정해진 오류 낱말)뿐 —
 *   DB가 낸 글 · 표 이름 · 아이디 · 홈 주소 · 보낸 값이 답에도 서버 기록에도 안 나와요.
 * - 덤(정답지 밖 · 25 문서 6장 B16 "스위치 열 가지 전부"): 맡기기 스위치를 하나씩 끈 공동 작성자로 읽기 문 전부를 불러
 *   **서버 문과 가짜 문이 같은 곳에서 막히는지** 견주고, 스위치마다 정답지 줄(I3-○)이 있는지 봐요.
 *
 * 쓰기 문에 틀린 값을 보내는 시험이라 다른 시험 파일과 같은 DB를 쓰지 않아요(restore.test.ts와 같은 방식 — 본 DB를 베낀 새 DB).
 * 새 DB를 만들 수 없는 곳(자동 시험의 Supabase 묶음)에서는 건너뛰어요.
 */

const ADMIN = inject("adminUrl");
const TMPL = `v2f_tmpl_${process.pid}`;
/** 이 시험이 쓰는 접속한 곳 — 문서용 주소 묶음(RFC 5737)에서 다른 시험과 안 겹치게 */
const IP_BASE = "203.0.113.";
const HOST = "home.test";
_setHashCostForTests(SEED_HASH_LOGN);

let root: Sql | null = null;
let sql: Sql | null = null;
let dbName = "";
const logs: string[] = [];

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
}, 120_000);
afterAll(async () => {
  _setPushTransportForTests(null);
  _setStorageForTests(null);
  if (!root) return;
  await root.unsafe(`drop database if exists ${TMPL} with (force)`);
  await root.end();
});

let seq = 0;
/** worlds = 세계형을 켜고 시험용 세계들을 넣은 홈(안 주면 세계형을 끈 홈 — V1 그대로) */
async function fresh(worlds = false): Promise<Sql> {
  dbName = `v2f_${process.pid}_${++seq}`;
  await root!.unsafe(`create database ${dbName} template ${TMPL}`);
  sql = postgres(dbUrl(dbName), { max: 8, prepare: false, onnotice: () => {} });
  _setStorageForTests(memoryStore());
  _resetAllForTests();
  logs.length = 0;
  if (worlds) {
    await seedWorlds(sql);
    await seedPlay(sql);
  }
  return sql;
}
afterEach(async () => {
  if (!sql) return;
  await sql.end();
  await root!.unsafe(`drop database if exists ${dbName} with (force)`);
  sql = null;
});

/* ── 브라우저 하나(서버 기록을 모아요) ───────────────────────── */

let ipSeq = 1;
class Browser {
  token: string | null = null;
  readonly ip = `${IP_BASE}${ipSeq++ % 250}`;
  cookies: string[] = [];
  async call(name: string, args: unknown[]): Promise<{ status: number; text: string; body: R }> {
    const headers: Record<string, string> = { "content-type": "application/json", host: HOST, origin: `http://${HOST}`, "sec-fetch-site": "same-origin", "x-forwarded-for": this.ip };
    if (this.token) headers.cookie = `${SESSION_COOKIE}=${this.token}`;
    const req = new Request(`http://${HOST}/api/door/${name}`, { method: "POST", headers, body: JSON.stringify({ args }) });
    const res = await handleDoorRequest(req, name, { doors: DOORS, db: () => sql!, viewer: resolveWho, log: (m: string) => logs.push(m) });
    const set = res.headers.getSetCookie();
    this.cookies.push(...set);
    const sc = set.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    if (sc) this.token = sc.split(";")[0]!.slice(SESSION_COOKIE.length + 1) || null;
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) as R };
  }
  /** 여러 읽기 문을 한 번에(B16 · POST /api/door/_batch) — 몸을 그대로 받을 수도 있게 */
  async batch(calls: unknown, extra: Record<string, string> = {}): Promise<{ status: number; text: string; body: { r?: { s: number; b: R }[]; error?: string }; cookies: string[] }> {
    const headers: Record<string, string> = { "content-type": "application/json", host: HOST, origin: `http://${HOST}`, "sec-fetch-site": "same-origin", "x-forwarded-for": this.ip, ...extra };
    if (this.token) headers.cookie = `${SESSION_COOKIE}=${this.token}`;
    const req = new Request(`http://${HOST}/api/door/_batch`, { method: "POST", headers, body: JSON.stringify({ args: calls }) });
    const res = await handleBatchRequest(req, { doors: DOORS, db: () => sql!, viewer: resolveWho, log: (m: string) => logs.push(m) });
    const text = await res.text();
    return { status: res.status, text, body: JSON.parse(text) as never, cookies: res.headers.getSetCookie() };
  }
}
async function as(who: Person, spec: "all" | `except:${string}` = "all"): Promise<Browser> {
  await sql!`update app.home_private set delegates = ${sql!.json(delegatesOf(spec))}`;
  const b = new Browser();
  if (who !== "guest" && who !== "left") {
    const r = await b.call("sign_in", [{ login_id: LOGIN[who as keyof typeof LOGIN], password: FAKE_LOGIN_PASSWORD, keep: true }]);
    expect(r.body.ok, `${who} 로그인`).toBe(true);
  }
  return b;
}

/* ── 읽기 문 전부 × 시험 자료의 번호 전부 ───────────────────── */

type Call = [name: string, args: unknown[]];
async function readCalls(s: Sql): Promise<Call[]> {
  const col = async (q: Promise<readonly Record<string, unknown>[]>) => (await q).map((r) => r.v as string);
  const boards = await col(s`select id as v from app.boards order by id`);
  const posts = await col(s`select id as v from app.posts order by id`);
  const files = await col(s`select id as v from app.files order by id`);
  const worlds = await col(s`select id as v from app.w_worlds order by id`);
  const themes = await col(s`select id as v from app.themes order by id`);
  const months = await col(s`select distinct substr(start_day, 1, 7) as v from app.calendar_events union select to_char(now(), 'YYYY-MM')`);
  const autos = await col(s`select id as v from app.auto_backups`);
  const calls: Call[] = [];
  const none = [
    "install_state", "my_application", "get_viewer", "get_home", "member_list", "join_pending_list", "join_config_get", "delegate_get", "my_account", "audit_list",
    "list_boards", "board_admin_list", "trash_list", "book_presets_mine", "list_themes", "color_sets_list", "dday_list", "calendar_list", "notify_count",
    "notify_prefs_get", "version_info", "notice_list", "notice_band", "health_check", "backup_status",
    "w_home_get", "w_owner_list", "w_mine", "w_rt_probe", "w_wake_look",
  ];
  for (const n of none) calls.push([n, []]);
  calls.push(["notify_list", [{}]], ["list_album_photos", [{}]]);
  for (const q of ["CANARY", "비밀", "a", ""]) calls.push(["find_posts", [{ q }]], ["find_cards", [{ q }]]);
  for (const b of boards) {
    calls.push(["get_board", [b]], ["list_posts", [b, {}]], ["list_posts", [b, { q: "CANARY" }]], ["log_speakers_known", [b]], ["log_style_mine", [b]], ["draft_get", [b, null]]);
    calls.push(["list_album_photos", [{ board: b }]]);
  }
  for (const b of boards) calls.push(["w_list", [b]]);
  for (const w of [...worlds, "no-such"]) calls.push(["w_get", [w]], ["w_member_pick", [w]], ["w_invite_people", [w]], ["w_link_list", [w]], ["w_char_desk", [w, null]], ["w_items", [w]], ["w_list_base", [w]], ["w_tool_base", [w]], ["w_tool_char", [w, "no-such"]], ["w_tool_lines", [w]], ["w_tool_world", [w]], ["w_tool_log", [w, {}]], ["w_tool_recent", [w]], ["w_tool_check", [w]], ["w_try_base", [w]], ["w_try_more", [w, 0]], ["w_try_char", [w, "no-such"]], ["w_place_base", [w]], ["w_place_uses", [w, "no-such"]], ["w_block_base", [w]], ["w_block_open", [w, "no-such"]], ["w_flag_uses", [w, "no-such"]], ["w_list_rows", [w, { kind: "item" }]], ["w_list_rows", [w, { kind: "skill", flt: "bad" }]], ["w_paste_look", [w, { kind: "item", table: "main", same: "skip", mode: "add", rows: [["붕대"], ["CANARY"]] }]]);
  const items = [...((await s`select id from app.w_list_items order by id limit 20`).map((x) => x.id as string)), "no-such"];
  for (const w of [...worlds, "no-such"]) for (const it of items) calls.push(["w_list_open", [w, it]], ["w_list_uses", [w, it]]);
  for (const c of [...((await s`select id from app.w_characters`).map((r) => r.id as string)), "no-such"]) calls.push(["w_char_get", [c]], ["w_bag", [c]]);
  for (const w of [...worlds, "no-such"]) calls.push(["w_play", [w]], ["w_places", [w, null]], ["w_room_trash", [w]]);
  for (const r of [...((await s`select id from app.w_rooms`).map((x) => x.id as string)), "no-such"]) calls.push(["w_msgs", [r, null]], ["w_msgs", [r, { after: "2000-01-01T00:00:00Z" }]], ["w_rt_token", [r]], ["w_entries", [r]], ["w_act_view", [r]], ["w_track", [r]]);
  // MPC 창(W6-①) — 시험 자료의 방 × MPC 번호(없는 번호까지)
  const mpcs = [...(await s`select id from app.w_list_items where kind = 'mpc'`).map((x) => x.id as string), "no-such"];
  for (const r of [...((await s`select id from app.w_rooms`).map((x) => x.id as string)), "no-such"]) for (const m of mpcs) calls.push(["w_mpc", [r, m, null]]);
  // 게시판 창 · 퀘스트창(W6-②) — 방 × 게시판 번호 / 캐릭터(방 없이 · 방마다)
  for (const r of [...((await s`select id from app.w_rooms`).map((x) => x.id as string)), "no-such"]) for (const b of ["labnotice", "no-such"]) calls.push(["w_board", [r, b, null]]);
  for (const c of await s`select c.id, rc.room_id from app.w_characters c left join app.w_room_chars rc on rc.character_id = c.id`) calls.push(["w_quests", [c.id as string, null]], ["w_quests", [c.id as string, c.room_id as string | null]], ["w_craft", [c.id as string, null]], ["w_farm", [c.id as string, null]], ["w_craft", [c.id as string, c.room_id as string | null]], ["w_farm", [c.id as string, c.room_id as string | null]], ...["w_base", "w_store", "w_letters", "w_radio", "w_growth", "w_pet", "w_bond"].flatMap((d): [string, unknown[]][] => [[d, [c.id as string, null]], [d, [c.id as string, c.room_id as string | null]]]));
  // 도감(W10-①-가) — 세계 × (캐릭터를 안 고름 · GM 모드 · 그 세계의 캐릭터) / 핸드아웃을 줄 수 있는 캐릭터(없는 핸드아웃)
  for (const w of await s`select id from app.w_worlds`) calls.push(["w_dex", [w.id as string, null, false]], ["w_dex", [w.id as string, null, true]], ["w_hand_who", [w.id as string, "no-such"]]);
  for (const c of await s`select id, world_id from app.w_characters`) calls.push(["w_dex", [c.world_id as string, c.id as string, false]]);
  // 뽑기 카드의 내 몫(W7-⑤) — 방 × 그 방의 줄 하나 · 없는 줄
  for (const r of await s`select room_id, min(id) as line from app.w_messages group by room_id`) calls.push(["w_draw_look", [r.room_id as string, r.line as string]], ["w_draw_look", [r.room_id as string, "no-such"]]);
  for (const r of await s`select id, world_id from app.w_rooms`) calls.push(["w_places", [r.world_id as string, r.id as string]]);
  for (const t of ["A".repeat(32), "no-such"]) calls.push(["w_link_look", [t]]);
  for (const p of posts) calls.push(["get_post", [p]], ["list_comments", [p]], ["list_memo_entries", [p]], ["get_log", [p]], ["get_log_parts", [p, 1, ["m0", "c0"]]]);
  for (const f of files) calls.push(["file_url", [f]], ["file_original", [f]]);
  calls.push(["file_urls", [files]]);
  for (const t of themes)
    calls.push(["list_widgets", [t]], ["layout_history_list", [t]], ["list_other_widgets", [t]], ["sticker_list", [t]], ["placed_sticker_list", [t]], ["theme_export", [t]]);
  const cals = await col(s`select id as v from app.widgets where kind = 'calendar' order by id`);
  for (const m of months) calls.push(["calendar_month", [m]], ...cals.map((w): Call => ["calendar_sticker_days", [w, m]]));
  for (const a of [...autos, "aaaaaaaaaaaaaaaaaaaa"]) calls.push(["backup_restore_preview", [a]]);
  calls.push(["backup_preview", [{ stage: "x", file_ids: [] }]]);
  return calls;
}

/** 숨겨야 하는 낱말 — 계정 · 글 비밀번호(그대로) · DB의 지문 · 서버 열쇠 · 로그인 표시의 지문 · 세는 열쇠 · 접속한 곳 */
async function secretWords(s: Sql): Promise<{ word: string; what: string }[]> {
  const out: { word: string; what: string }[] = [
    { word: FAKE_LOGIN_PASSWORD, what: "계정 비밀번호(그대로)" },
    { word: FAKE_POST_PASSWORD, what: "글 비밀번호(그대로)" },
    { word: IP_BASE, what: "접속한 곳(IP 그대로)" },
  ];
  const add = async (q: Promise<readonly Record<string, unknown>[]>, what: string) => {
    for (const r of await q) if (typeof r.v === "string" && r.v.length >= 12) out.push({ word: r.v, what });
  };
  await add(s`select pw_hash as v from app.member_secrets`, "계정 비밀번호의 지문");
  await add(s`select pw_hash as v from app.post_secrets where pw_hash is not null`, "글 비밀번호의 지문");
  // 기기 알림의 공개 쪽 열쇠(vapid_public)는 브라우저가 알림을 켤 때 받아야 하는 값이라 빼요(D10-B13 · 공개 열쇠)
  await add(s`select value as v from app.home_secrets where name <> 'vapid_public'`, "서버 열쇠(home_secrets)");
  await add(s`select token_hash as v from app.sessions`, "로그인 표시의 지문");
  await add(s`select key_hash as v from app.rate_counters`, "세는 열쇠");
  await add(s`select key_hash as v from app.post_passes`, "글 통과표의 지문");
  await add(s`select code_hash as v from app.reset_codes`, "다시 정하기 코드의 지문");
  return out;
}

/* ── 정답지 줄 ─────────────────────────────────────────────── */

const DB_TEXT = [/violates/i, /syntax error/i, /relation "/i, /column "/i, /duplicate key/i, /PostgresError/i, /\bapp\.[a-z_]+/, /\bat [A-Za-z_.]+ \(/, /SQLSTATE/i, /current transaction/i];
const FAIL_KEYS = new Set(["ok", "error", "reason", "left", "fields", "long", "lock"]);
const FAIL_WORDS = new Set(["notfound", "forbidden", "locked", "blocked", "invalid"]);
const FIXED_BODIES = new Set(['{"error":"origin"}', '{"error":"request"}', '{"error":"nodoor"}', '{"error":"too_big"}', '{"error":"server"}']);
/** 일부러 보내는 이상한 값 — 이 낱말이 답에 되돌아오면 안 돼요 */
const ECHO = "ECHO7b1f";
const WEIRD: unknown[][] = [
  [`'; drop table app.posts; -- ${ECHO}`],
  [{ id: `${ECHO}`, x: { y: [1, { z: ECHO }] } }, ECHO, -1, 1e308],
  [null, null, null, null],
  [12345, true, [ECHO]],
  [`${ECHO}${"가".repeat(20_000)}`],
  [{ __proto__: { admin: true }, constructor: ECHO }],
  ["\u0000\u0001" + ECHO],
];

function checkFailShape(text: string, body: R, status: number, where: string) {
  if (status !== 200) {
    expect(FIXED_BODIES.has(text), `${where}: 문까지 못 간 답은 정해진 몸 하나(${text.slice(0, 120)})`).toBe(true);
    return;
  }
  if (body.ok === true) return;
  const extra = Object.keys(body).filter((k) => !FAIL_KEYS.has(k));
  expect(extra, `${where}: 실패 답에 정해진 칸만`).toEqual([]);
  expect(FAIL_WORDS.has(body.error as string), `${where}: 오류 낱말 ${String(body.error)}`).toBe(true);
  if (body.reason !== undefined) expect(/^[a-z_]{1,40}$/.test(String(body.reason)), `${where}: 까닭은 정해진 낱말(${String(body.reason)})`).toBe(true);
  for (const k of ["fields", "long"] as const) if (body[k] !== undefined) for (const f of body[k] as string[]) expect(/^[a-z_.0-9]{1,60}$/i.test(f), `${where}: ${k}는 칸 이름만(${f})`).toBe(true);
}

const lines = SHEET.filter((l) => l.since === "B16");

const PROBES: Record<string, () => Promise<void>> = {
  /** 모든 표 · 응답 · 오류 정보 복사에 계정 비밀번호 · 키 · 접속한 곳 0 */
  async B11() {
    const s = await fresh(true);
    // 남는 흔적을 일부러 만들어요: 로그인(성공 · 실패) · 글 비밀번호(맞음 · 틀림) · 다시 정하기 코드 · 가입 신청
    const owner = await as("owner");
    const stranger = new Browser();
    await stranger.call("sign_in", [{ login_id: LOGIN.member1, password: "틀린-비밀번호", keep: false }]);
    await stranger.call("sign_in", [{ login_id: "없는아이디", password: FAKE_LOGIN_PASSWORD, keep: false }]);
    const [pw] = await s`select post_id from app.post_secrets where pw_hash is not null limit 1`;
    if (pw) {
      await stranger.call("post_unlock", [pw.post_id, "틀림"]);
      await stranger.call("post_unlock", [pw.post_id, FAKE_POST_PASSWORD]);
    }
    await owner.call("member_reset_code", [PERSON_ID.member1]);
    await new Browser().call("join_apply", [{ nickname: "새 손님", login_id: "newcomer", password: FAKE_LOGIN_PASSWORD, answer: "", age_ok: true }]);

    const words = await secretWords(s);
    expect(words.filter((w) => w.what === "로그인 표시의 지문").length, "로그인 흔적이 생겼어요").toBeGreaterThan(0);
    expect(words.filter((w) => w.what === "세는 열쇠").length, "세는 흔적이 생겼어요").toBeGreaterThan(0);

    // ① 모든 표: 비밀번호 · 접속한 곳을 그대로 적은 칸 0
    const tables = (await s`select table_name from information_schema.tables where table_schema = 'app' and table_type = 'BASE TABLE' order by 1`).map((r) => r.table_name as string);
    expect(tables.length).toBeGreaterThan(40);
    for (const t of tables) {
      const rows = await s.unsafe(`select to_jsonb(x)::text as t from app.${t} x`);
      const all = rows.map((r) => r.t as string).join("\n");
      for (const w of [FAKE_LOGIN_PASSWORD, FAKE_POST_PASSWORD, IP_BASE]) expect(all.includes(w), `표 app.${t}에 ${w === IP_BASE ? "접속한 곳" : "비밀번호"}이 그대로`).toBe(false);
    }

    // ② 모든 응답: 사람 열 명 × 읽기 문 전부
    const calls = await readCalls(s);
    expect(calls.length).toBeGreaterThan(300);
    const seen = new Set<string>();
    for (const who of PEOPLE) {
      const b = await as(who);
      for (const [name, args] of calls) {
        const r = await b.call(name, args);
        seen.add(name);
        for (const w of words) expect(r.text.includes(w.word), `${who} · ${name}(${JSON.stringify(args).slice(0, 80)})의 답에 ${w.what}`).toBe(false);
      }
      for (const c of b.cookies) for (const w of words) expect(c.includes(w.word), `${who}의 쿠키에 ${w.what}`).toBe(false);
    }
    const reads = Object.entries(DOORS).filter(([, d]) => d.mode === "read").map(([n]) => n);
    expect(reads.filter((n) => !seen.has(n)), "훑지 않은 읽기 문").toEqual([]);

    // ③ 쓰기 문에 틀린 값(주인 · 손님) — 답에도 0
    for (const b of [await as("owner"), new Browser()])
      for (const name of Object.keys(DOORS))
        for (const args of WEIRD.slice(0, 2)) {
          const r = await b.call(name, args);
          for (const w of words) expect(r.text.includes(w.word), `${name}(틀린 값)의 답에 ${w.what}`).toBe(false);
        }

    // ④ 서버 기록 · 오류 정보 복사
    for (const l of logs) for (const w of words) expect(l.includes(w.word), `서버 기록에 ${w.what}`).toBe(false);
    const info = errorInfoText({
      error: Object.assign(new Error(`login ${LOGIN.member1} ${FAKE_LOGIN_PASSWORD} ${IP_BASE}9 ${words.at(-1)!.word}`), { name: "PostgresError" }),
      pathname: `/b/b-diary/p-secret?q=${FAKE_POST_PASSWORD}`,
      ua: "Mozilla/5.0 (Linux; Android 14) Chrome/130.0",
      digest: "abc123",
    });
    for (const w of [...words.map((x) => x.word), LOGIN.member1, "b-diary", "p-secret"]) expect(info.includes(w), `오류 정보 복사에 ${w}`).toBe(false);
  },

  /** 여러 읽기 문을 한 번에 — 따로 부른 것과 같은 답 · 정해진 거절 */
  async Z48() {
    const s = await fresh(true);
    const calls = (await readCalls(s)).filter(([n]) => n !== "health_check" && n !== "get_home"); // 연결 점검 · 홈은 그때의 시각 · 저장소 쪽지가 섞여 두 번 부르면 달라요
    // 사람마다: 묶음의 답 = 하나씩 부른 답(같은 순서 · 같은 몸)
    for (const who of ["guest", "pending", "member1", "co", "owner"] as const) {
      const b = await as(who);
      for (let i = 0; i < calls.length; i += DOOR_BATCH.max) {
        const part = calls.slice(i, i + DOOR_BATCH.max);
        const got = await b.batch(part);
        expect(got.status, `${who} 묶음`).toBe(200);
        expect(got.body.r!.length).toBe(part.length);
        for (let k = 0; k < part.length; k++) {
          const [name, args] = part[k]!;
          const one = await b.call(name, args);
          expect({ s: got.body.r![k]!.s, b: got.body.r![k]!.b }, `${who} · ${name}(${JSON.stringify(args).slice(0, 60)})`).toEqual({ s: one.status, b: one.body });
        }
        // 서버만 읽는 자리(서버 열쇠 · 다시 정하기 코드 · 세는 표)의 표식은 주인을 포함해 누구에게도 0 — 나머지는 위에서 "하나씩 부른 답과 같음"으로 봐요
        expect(/CANARY-90[123]/.test(got.text), `${who} 묶음에 서버만 읽는 표식`).toBe(false);
      }
    }
    // 정해진 거절
    const g = new Browser();
    const bad = async (body: unknown, why: string, status = 400, extra: Record<string, string> = {}) => {
      const r = await g.batch(body, extra);
      expect({ status: r.status, text: r.text }, why).toEqual({ status, text: JSON.stringify({ error: status === 403 ? "origin" : "request" }) });
    };
    await bad([["get_home", []], ["post_create", ["b-diary", {}]]], "쓰기 문이 섞임");
    await bad([["get_home", []], ["sign_in", [{}]]], "로그인(쓰기 문)");
    await bad([["no_such", []]], "모르는 문");
    await bad([["__proto__", []]], "물려받은 이름");
    await bad([["_batch", []]], "묶음 안의 묶음");
    await bad([], "빈 묶음");
    await bad(Array.from({ length: DOOR_BATCH.max + 1 }, () => ["get_home", []]), "너무 많음");
    await bad([["get_home"]], "인자 목록 없음");
    await bad([["get_home", "x"]], "인자가 목록이 아님");
    await bad("get_home", "묶음이 목록이 아님");
    await bad([["get_home", []]], "다른 사이트", 403, { origin: "https://evil.example", "sec-fetch-site": "cross-site" });
    // 로그인 쿠키는 이름마다 하나
    const o = await as("owner");
    const many = await o.batch([["get_viewer", []], ["list_boards", []], ["get_home", []], ["notify_count", []]]);
    const names = many.cookies.map((c) => c.split("=")[0]);
    expect(new Set(names).size).toBe(names.length);
    // 브라우저 쪽이 묶는 문 = 서버의 읽기 문(같은 목록)
    expect([...READ_DOORS].sort()).toEqual(Object.values(DOORS).filter((d) => d.mode === "read").map((d) => d.name).sort());
  },

  /** 오류 응답 · 오류 정보 복사 안에 키 · 아이디 · 홈 주소 · 글 번호 0 · DB가 낸 오류 글이 그대로 안 나옴 */
  async S12() {
    const s = await fresh(true);
    const ids = (await s`select login_id from app.members`).map((r) => r.login_id as string);
    const postIds = (await s`select id from app.posts`).map((r) => r.id as string);
    const words = await secretWords(s);
    const names = Object.keys(DOORS);
    expect(names.length).toBeGreaterThanOrEqual(163);
    const people: [string, Browser][] = [
      ["손님", new Browser()],
      ["멤버", await as("member1")],
      ["주인", await as("owner")],
    ];
    let fails = 0;
    for (const [who, b] of people)
      for (const name of names)
        for (const args of WEIRD) {
          const r = await b.call(name, args);
          const where = `${who} · ${name}(${JSON.stringify(args).slice(0, 60)})`;
          checkFailShape(r.text, r.body, r.status, where);
          if (r.status !== 200 || r.body.ok === false) {
            fails++;
            expect(r.text.includes(ECHO), `${where}: 보낸 값이 실패 답에 되돌아옴`).toBe(false);
            expect(r.text.includes(HOST), `${where}: 홈 주소`).toBe(false);
            for (const re of DB_TEXT) expect(re.test(r.text), `${where}: DB가 낸 글(${re})`).toBe(false);
            for (const id of ids) expect(new RegExp(`"${id}"`).test(r.text), `${where}: 아이디 ${id}`).toBe(false);
            for (const p of postIds) expect(r.text.includes(`"${p}"`), `${where}: 글 번호 ${p}`).toBe(false);
            for (const w of words) expect(r.text.includes(w.word), `${where}: ${w.what}`).toBe(false);
          }
        }
    expect(fails, "틀린 값의 대부분은 거절돼요").toBeGreaterThan(names.length * 3);
    // 서버 기록: 문 이름 · 오류의 종류만(DB가 낸 글 · 보낸 값 0)
    for (const l of logs) {
      expect(l.includes(ECHO), `서버 기록에 보낸 값: ${l.slice(0, 160)}`).toBe(false);
      for (const re of DB_TEXT.slice(0, 4)) expect(re.test(l), `서버 기록에 DB가 낸 글: ${l.slice(0, 160)}`).toBe(false);
    }
    // 문 이름 · 길이 · 모양이 틀린 요청
    const bad = async (path: string, init: RequestInit & { headers?: Record<string, string> }) => {
      const res = await handleDoorRequest(new Request(`http://${HOST}/api/door/${path}`, init), path, { doors: DOORS, db: () => s, viewer: resolveWho, log: (m: string) => logs.push(m) });
      const text = await res.text();
      expect(FIXED_BODIES.has(text), `${path}: ${text}`).toBe(true);
      expect(text.includes(ECHO)).toBe(false);
    };
    const h = { "content-type": "application/json", host: HOST, origin: `http://${HOST}`, "sec-fetch-site": "same-origin" };
    await bad(`no_such_${ECHO}`, { method: "POST", headers: h, body: JSON.stringify({ args: [] }) });
    await bad("get_home", { method: "POST", headers: h, body: `{"args": [${ECHO}` });
    await bad("get_home", { method: "POST", headers: { ...h, origin: `https://${ECHO}.example` }, body: JSON.stringify({ args: [] }) });
    await bad("get_home", { method: "POST", headers: h, body: JSON.stringify({ args: ECHO }) });
    await bad("get_home", { method: "GET", headers: h });
    await bad("get_home", { method: "POST", headers: h, body: JSON.stringify({ args: ["x".repeat(5 * 1024 * 1024)] }) });
  },
};

describe.skipIf(!ADMIN)("정답지 — B16(전체 훑기)", () => {
  it("B16에서 켠 줄마다 해 보는 일이 있어요", () => {
    expect(Object.keys(PROBES).sort()).toEqual(lines.map((l) => l.id).sort());
  });
  for (const l of lines) it(`${l.id}: ${l.say}`, async () => PROBES[l.id]!(), 600_000);
});

/* ── 스위치 열 가지 전부(덤) ─────────────────────────────────── */

describe.skipIf(!ADMIN)("맡기기 스위치 열 가지 — 하나씩 끈 공동 작성자", () => {
  it("V1 스위치 아홉마다 '그것만 끈' 정답지 줄(I3-○)이 있고, 세계형 스위치는 홈 쪽 문 어디에도 안 쓰여요(세계형 설정 문 w_home_set만 — 정답지 Y17)", () => {
    expect(DELEGATE_KEYS.length).toBe(10);
    for (const k of DELEGATE_KEYS_V1) {
      const has = SHEET.some((l) => l.id.startsWith("I3-") && l.delegates === `except:${k}`);
      expect(has, `스위치 ${k}을(를) 끈 줄`).toBe(true);
    }
    const src = readdirSafe(join(ROOT, "lib/server/doors")).map((f) => readFileSync(join(ROOT, "lib/server/doors", f), "utf8")).join("\n");
    // 'world'는 게시판 · 휴지통 줄의 종류로, 그리고 맡기기 값을 저장하는 문(delegate_set)의 열쇠 이름으로만 나와요 — 맡은 것으로 쓰는 곳 0
    const uses = [...src.matchAll(/.{0,40}["']world["']/g)].map((m) => m[0]).filter((x) => /has_delegate|holds\(|delegate[s]?(\.|\[)/.test(x));
    expect(uses, "V1 서버 문이 세계형 스위치를 봐요").toEqual([]);
  });

  it("읽기 문 전부: 스위치 하나를 끄면 막히는 곳이 서버 문 · 가짜 문에서 같아요(열 가지 전부)", async () => {
    const s = await fresh();
    const calls = (await readCalls(s)).filter(([n]) => !["get_log_parts", "file_urls"].includes(n));
    const outcome = (r: R) => (r.ok ? "ok" : String(r.error));
    const diff: string[] = [];
    const shut = new Map<string, Set<string>>();
    for (const k of ["(모두 켬)", ...DELEGATE_KEYS]) {
      shut.set(k, new Set());
      const spec = k === "(모두 켬)" ? ("all" as const) : (`except:${k}` as const);
      const b = await as("co", spec);
      _resetAllForTests();
      mutate((db) => {
        db.home_private.delegates = { ...db.home_private.delegates, ...delegatesOf(spec) };
      });
      setSession({ id: PERSON_ID.co, keepLogin: false });
      for (const [name, args] of calls) {
        const sv = outcome((await b.call(name, args)).body);
        if (sv === "forbidden") shut.get(k)!.add(name);
        const fk = (fakeDoors as unknown as Record<string, ((...a: unknown[]) => Promise<R>) | undefined>)[name];
        if (!fk) continue;
        const stop = fakeDoors._beforeDoor(name);
        const fv = outcome(stop ? (stop as R) : await fk(...args));
        // 둘 다 되거나 · 둘 다 같은 까닭으로 막혀야 해요(시험 자료에만 있는 번호는 가짜 쪽이 "없음"일 수 있어 notfound끼리는 같게 봐요)
        if (sv !== fv && !(sv === "notfound" || fv === "notfound")) diff.push(`${k} · ${name}(${JSON.stringify(args).slice(0, 50)}) 서버 ${sv} / 가짜 ${fv}`);
      }
    }
    expect(diff, "스위치를 끈 공동 작성자에게 두 문의 답이 달라요").toEqual([]);
    // 시험이 헛돌지 않았는지: 스위치마다 그 스위치의 읽기 문이 실제로 막혔어요
    const want: Record<string, string> = { members: "member_list", approve: "join_pending_list", join: "join_config_get", boards: "board_admin_list", theme: "color_sets_list", backup: "backup_status" };
    const base = shut.get("(모두 켬)")!;
    for (const [k, door] of Object.entries(want)) expect(shut.get(k)!.has(door) && !base.has(door), `${k}을(를) 끄면 ${door}이(가) 막혀요`).toBe(true);
    expect([...shut.get("world")!].filter((n) => !base.has(n)), "세계형 스위치를 끄면 [실시간 확인]과 제때 오는 알림의 점검 줄만 막혀요 · V1 읽기 문은 그대로").toEqual(["w_rt_probe", "w_wake_look"]);
  }, 600_000);
});

function readdirSafe(dir: string): string[] {
  return readdirSync(dir).filter((f) => f.endsWith(".ts"));
}

it("정답지 전체: 끝난 묶음이 B0 ~ B16 전부예요(마무리 점검)", () => {
  const all = [...new Set(LINE_PLAN.map(([, b]) => b))];
  expect(all.filter((b) => !DONE.includes(b))).toEqual([]);
});
