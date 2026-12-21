import "server-only";
import { DOOR_BATCH } from "@/lib/config/limits";
import type { Result } from "@/lib/data/types";
import type { Db, Tx } from "./db";
import { FORBIDDEN, NOT_FOUND, type AnyDoor, type DoorCtx, type DoorList, type ViewerResolver, type Who } from "./door";
import { checkOrigin } from "./origin";
import { passHash, passOps, readPassToken } from "./passes";
import { clearCookie, readToken, sessionOps, touchSession } from "./session";
import { storage, type Store } from "./storage";

/**
 * 문을 부르는 요청 하나를 받아 답 하나로 — `app/api/door/[name]/route.ts`가 이것만 불러요.
 *
 * 답의 모양(브라우저 쪽 문 lib/data/server가 읽어요):
 * - 문이 낸 답(됨 · 거절 · 없음 …)은 **늘 200**이고 몸은 `Result` 그대로예요.
 *   그래서 "남의 비공개 글 · 지워진 글 · 없는 글"의 응답이 상태 · 모양까지 같아요(D7 9장 7번 · 실험 29).
 * - 문까지 못 간 요청은 정해진 몸 하나씩: 403 `{"error":"origin"}` · 400 `{"error":"request"}` ·
 *   404 `{"error":"nodoor"}` · 413 `{"error":"too_big"}` · 500 `{"error":"server"}`.
 * - **모든 응답**에 "어디에도 저장하지 마세요" 머리말을 붙여요(사람마다 다른 응답 — X1-05).
 * - 서버 오류의 몸에는 DB가 낸 글 · 표 이름 · 값이 없어요(D8 17장 S12). 자세한 것은 서버 기록에만, 그것도 값 없이.
 * - 로그인 표시 쿠키(`Set-Cookie`)는 **문이 됨으로 끝났을 때만** 붙여요(B2 · lib/server/session.ts). 살아 있는 로그인은
 *   올 때마다 끝나는 때를 늘리고, 맞는 줄이 없는 옛 쿠키는 지워 줘요.
 * - 홈이 준비되지 않았으면(설치 전 · 주인 줄이 없음) 설치 문 말고는 "없음"이에요(D7 S3 · S15 · X1-08).
 */

/** 문에 보내는 몸의 끝(바이트) — Vercel 함수가 받는 몸은 4.5MB까지라 그 아래로(D8 18장 G 2번 · D10 1장) */
export const DOOR_BODY_MAX = 4 * 1024 * 1024;

export type Meter = (m: { door: string; ms: number; outBytes: number; status: number }) => void;

export type HandleDeps = {
  doors: DoorList;
  db: () => Db;
  viewer: ViewerResolver;
  now?: () => Date;
  /** 예산 재는 틀(24 문서 5-1)이 끼우는 자리 — 평소에는 없어요 */
  meter?: Meter;
  /** 서버 기록에 한 줄(시험이 가로챌 수 있게) */
  log?: (line: string) => void;
  /** 사진 저장소(B5) — 안 주면 환경 값으로 만든 R2(시험은 메모리 저장소를 끼워요) */
  store?: () => Store;
  /**
   * 답을 보낸 뒤에 할 일을 넘기는 곳(B13 · 문의 `ctx.later`) — 서버 길은 Next의 `after`를 넣어요.
   * 안 주면(시험) 답 전에 기다려 끝내요.
   */
  background?: (work: Promise<void>) => void;
};

const HEADERS: Record<string, string> = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
};

function answer(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: HEADERS });
}

/** 문의 답이 `{ ok: false }`일 때 거래를 없던 일로 돌리려고 던지는 표시(바깥으로 새지 않아요) */
class Undo extends Error {
  constructor(readonly result: Result<unknown>) {
    super("undo");
  }
}

/** 서버 기록용 — 오류에서 값이 섞일 수 있는 글(message · detail)은 빼고 종류만 */
export function describeError(err: unknown): string {
  const e = (err ?? {}) as { name?: unknown; code?: unknown; table_name?: unknown; constraint_name?: unknown; routine?: unknown; stack?: unknown };
  const parts = [`name=${typeof e.name === "string" ? e.name : "?"}`];
  if (typeof e.code === "string") parts.push(`code=${e.code}`);
  if (typeof e.table_name === "string") parts.push(`table=${e.table_name}`);
  if (typeof e.constraint_name === "string") parts.push(`constraint=${e.constraint_name}`);
  if (typeof e.routine === "string") parts.push(`routine=${e.routine}`);
  // 어디서 났는지(파일 · 줄)만 — 첫 줄(오류 글)은 버려요
  const at =
    typeof e.stack === "string"
      ? e.stack
          .split("\n")
          .map((l) => l.trim())
          .filter((l) => l.startsWith("at ")) // 오류 글이 여러 줄이어도 "at …" 줄만(글에는 값이 섞일 수 있어요)
          .slice(0, 3)
          .map((l) => l.replace(/^at\s+/, ""))
          .join(" < ")
      : "";
  if (at) parts.push(`at=${at}`);
  return parts.join(" ");
}

async function readArgs(req: Request): Promise<{ ok: true; args: unknown[] } | { ok: false; status: 400 | 413; body: { error: string } }> {
  const bad = { ok: false as const, status: 400 as const, body: { error: "request" } };
  const type = (req.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase();
  if (type !== "application/json") return bad;
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > DOOR_BODY_MAX) return { ok: false, status: 413, body: { error: "too_big" } };
  let text: string;
  try {
    text = await req.text();
  } catch {
    return bad;
  }
  if (Buffer.byteLength(text, "utf8") > DOOR_BODY_MAX) return { ok: false, status: 413, body: { error: "too_big" } };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return bad;
  }
  const args = (parsed as { args?: unknown } | null)?.args;
  if (!Array.isArray(args)) return bad;
  return { ok: true, args };
}

/**
 * 이 거래의 "지금 보는 사람"을 DB에 알려요(D10 B1) — DB의 공통 잠금 함수(app.my_role() …)가 이 값으로 역할을 그때그때 읽어요.
 * `passKey` = 이 브라우저의 비밀번호 통과표 지문(B4 · lib/server/passes.ts) — 읽기 규칙이 "푼 비밀번호 글"을 이 값으로만 더 내줘요.
 * `asViewer`면 안쪽 읽기 역할로 갈아입어요. 그 뒤로 이 거래는 읽기 규칙이 내주는 줄만 읽고, 아무것도 쓸 수 없어요.
 * 값은 거래가 끝나면 사라져요(`set local` · 풀러의 거래 모드에서도 다음 요청에 남지 않아요).
 * 갈아입은 뒤에 서버 모습으로 되돌아가는 길은 두지 않았어요(한 거래에서 두 모습을 오가다 순서가 꼬이면 규칙 없이 읽을 수 있어서).
 */
export async function enterViewerScope(tx: Tx, viewerId: string | null, asViewer: boolean, passKey: string | null = null): Promise<void> {
  // DB를 한 번만 오가게 물음 하나로(역할 갈아입기 = `set local role`과 같은 일)
  if (asViewer) await tx`select set_config('app.viewer_id', ${viewerId ?? ""}, true), set_config('app.pass_key', ${passKey ?? ""}, true), set_config('role', 'app_reader', true)`;
  else await tx`select set_config('app.viewer_id', ${viewerId ?? ""}, true), set_config('app.pass_key', ${passKey ?? ""}, true)`;
}

type Ran = { result: Result<unknown>; cookies: string[] };
/** 내려가기 전 걸음이 넘기는 설정 하나의 크기 끝(글자 — 볼 수 있는 방 번호 400개쯤) */
const PREP_MAX = 64 * 1024;

async function runDoor(door: AnyDoor, args: unknown[], headers: Headers, deps: HandleDeps): Promise<Ran> {
  const sql = deps.db();
  const now = (deps.now ?? (() => new Date()))();
  // 값 검사는 DB에 닿기 전에(틀린 값으로 DB를 두드리지 못하게)
  const checked = door.input(args);
  if (!checked.ok) return { result: checked.fail, cookies: [] };
  const input = checked.value;
  // 앞 걸음(거래 밖): 틀린 횟수를 먼저 올리고, 한도를 넘었으면 여기서 끝
  const note: Record<string, unknown> = {};
  const store = deps.store ?? storage;
  if (door.guard) {
    // 앞 걸음의 "누구인가"는 미리 보기뿐이에요(거래 밖 · 쿠키를 건드리지 않음) — 권한은 문의 일이 거래 안에서 다시 정해요
    const peek = async () => (await deps.viewer(sql as unknown as Tx, headers, now)).viewer;
    const stop = await door.guard({ db: sql, headers, now, note, viewer: peek, store }, input);
    if (stop) return { result: stop, cookies: [] };
  }
  const after: Array<(db: Db) => Promise<void>> = [];
  const later: Array<(db: Db) => Promise<void>> = [];
  let who: Who | null = null;
  let session: ReturnType<typeof sessionOps> | null = null;
  let pass: ReturnType<typeof passOps> | null = null;
  const passToken = readPassToken(headers);
  const work = async (tx: Tx): Promise<Result<unknown>> => {
    who = await deps.viewer(tx, headers, now);
    if (!who.ready && !door.beforeReady) throw new Undo(NOT_FOUND); // 홈이 준비되지 않았으면 설치 문 말고는 없는 길
    const viewer = who.viewer;
    if (door.open === "signed_in" && viewer.id === null) throw new Undo(FORBIDDEN);
    session = sessionOps(tx, who, door.mode === "write", now);
    pass = passOps(tx, passToken, door.mode === "write");
    const ctx: DoorCtx = { viewer, tx, now, afterCommit: (fn) => void after.push(fn), later: (fn) => void later.push(fn), session: session.ops, pass: pass.ops, pre: note, headers, store };
    // 내려가기 전 걸음(W5-①) — 서버 모습으로 셈해 거래 안 설정으로 넘겨요. 이름은 app.w_… 만(다른 설정 — 보는 사람 · 역할 — 을 못 바꾸게)
    if (door.prep) {
      const set = await door.prep(ctx, input, note);
      for (const [k, val] of Object.entries(set)) {
        if (!/^app\.w_[a-z_]{1,30}$/.test(k) || typeof val !== "string" || val.length > PREP_MAX) throw new Error(`[door] ${door.name}: prep setting ${k} refused`);
        await tx`select set_config(${k}, ${val}, true)`;
      }
    }
    await enterViewerScope(tx, viewer.id, door.mode === "read" && door.reads !== "server", passToken ? passHash(passToken) : null);
    const result = await door.run(ctx, input);
    if (!result.ok) throw new Undo(result); // 거절 · 없음이면 이 거래에서 쓴 것은 통째로 없던 일
    return result;
  };
  let result: Result<unknown>;
  let done = false;
  try {
    result = (await (door.mode === "read" ? sql.begin("isolation level repeatable read read only", work) : sql.begin(work))) as Result<unknown>;
    done = true;
  } catch (err) {
    if (err instanceof Undo) result = err.result;
    else throw err;
  }
  // 쿠키: 문이 됨으로 끝나 로그인을 바꿨으면 그것 · 아니면 살아 있는 로그인을 늘리거나(올 때마다) 옛 쿠키를 지움
  const s = session as ReturnType<typeof sessionOps> | null;
  const w = who as Who | null;
  let cookie: string | null = done && s ? s.cookie() : null;
  if (!(done && s?.touched()) && w) {
    try {
      const renewed = await touchSession(sql, w, now, readToken(headers));
      cookie ??= renewed;
    } catch (err) {
      (deps.log ?? console.error)(`[door] session touch failed door=${door.name} ${describeError(err)}`);
    }
    if (!cookie && w.stale) cookie = clearCookie();
  }
  if (done) {
    // 저장이 끝난 뒤의 일은 답을 막지 않아요(하나가 실패해도 나머지는 해요 · 답은 이미 정해졌어요)
    for (const fn of after) {
      try {
        await fn(sql);
      } catch (err) {
        (deps.log ?? console.error)(`[door] after-commit failed door=${door.name} ${describeError(err)}`);
      }
    }
    if (later.length) {
      const work = (async () => {
        for (const fn of later) {
          try {
            await fn(sql);
          } catch (err) {
            (deps.log ?? console.error)(`[door] later failed door=${door.name} ${describeError(err)}`);
          }
        }
      })();
      if (deps.background) deps.background(work);
      else await work;
    }
  }
  const p = pass as ReturnType<typeof passOps> | null;
  const passCookie = done && p ? p.cookie() : null;
  return { result, cookies: [cookie, passCookie].filter((c): c is string => !!c) };
}

export async function handleDoorRequest(req: Request, name: string, deps: HandleDeps): Promise<Response> {
  const started = performance.now();
  const done = (res: Response, outBytes: number): Response => {
    deps.meter?.({ door: name, ms: performance.now() - started, outBytes, status: res.status });
    return res;
  };
  const fixed = (status: number, body: { error: string }) => done(answer(status, body), JSON.stringify(body).length);

  if (req.method !== "POST") return fixed(405, { error: "request" });
  if (!checkOrigin(req.headers).ok) return fixed(403, { error: "origin" });
  const read = await readArgs(req);
  if (!read.ok) return fixed(read.status, read.body);
  const door = Object.prototype.hasOwnProperty.call(deps.doors, name) ? deps.doors[name] : undefined;
  if (!door) return fixed(404, { error: "nodoor" });

  try {
    const { result, cookies } = await runDoor(door, read.args, req.headers, deps);
    const text = JSON.stringify(result);
    const headers = new Headers(HEADERS);
    for (const c of cookies) headers.append("set-cookie", c);
    return done(new Response(text, { status: 200, headers }), Buffer.byteLength(text, "utf8"));
  } catch (err) {
    (deps.log ?? console.error)(`[door] server error door=${name} ${describeError(err)}`);
    return fixed(500, { error: "server" });
  }
}

/**
 * 여러 읽기 문을 한 번에(백엔드 B16 · 확정 2026-12-14 — 홈을 새로 열 때 13번 묻던 것을 줄이려고 · D10-B16).
 *
 * - 길은 같은 `POST /api/door/_batch`(문 이름은 밑줄로 시작하지 않아서 안 겹쳐요) · 몸은 `{ args: [[문 이름, 인자 목록], …] }`.
 * - **읽기 문만**(`mode: "read"`) · `DOOR_BATCH.max`개까지. 쓰기 문 · 모르는 문 · 모양이 틀리면 묶음 전체가 400 `{"error":"request"}`
 *   (문 하나씩 부를 때와 같은 낱말) — 쓰기는 늘 하나씩이에요(거래 하나 = 문 하나 · 쿠키도 그 문의 것).
 * - 문마다 **따로 부른 것과 똑같이** 돌아요(문마다 자기 거래 · "누구인가"도 문마다 · 값 검사 · 홈 준비 · 잠금 규칙 그대로).
 *   답은 `{ r: [{ s: 상태, b: 몸 }, …] }` — 상태 · 몸은 문 하나를 부를 때와 같아요(200 + Result / 500 + {"error":"server"}).
 * - 로그인 쿠키(늘리기 · 옛 쿠키 지우기)는 같은 이름이면 마지막 것 하나만 붙여요.
 * - 예산 재는 틀(meter)은 문마다 한 번씩 세요(DB에서 받는 양을 문마다 보려고). 서버 호출 수는 이 요청 하나예요.
 */
export const BATCH_NAME = "_batch";

export async function handleBatchRequest(req: Request, deps: HandleDeps): Promise<Response> {
  const fixed = (status: number, body: { error: string }) => answer(status, body);
  if (req.method !== "POST") return fixed(405, { error: "request" });
  if (!checkOrigin(req.headers).ok) return fixed(403, { error: "origin" });
  const read = await readArgs(req);
  if (!read.ok) return fixed(read.status, read.body);
  const list = read.args;
  if (list.length < 1 || list.length > DOOR_BATCH.max) return fixed(400, { error: "request" });
  const calls: { door: AnyDoor; args: unknown[] }[] = [];
  for (const one of list) {
    if (!Array.isArray(one) || one.length !== 2 || typeof one[0] !== "string" || !Array.isArray(one[1])) return fixed(400, { error: "request" });
    const door = Object.prototype.hasOwnProperty.call(deps.doors, one[0]) ? deps.doors[one[0]] : undefined;
    if (!door || door.mode !== "read") return fixed(400, { error: "request" });
    calls.push({ door, args: one[1] as unknown[] });
  }
  const out: { s: number; b: unknown }[] = new Array(calls.length);
  const cookies = new Map<string, string>();
  let next = 0;
  const worker = async () => {
    for (let i = next++; i < calls.length; i = next++) {
      const { door, args } = calls[i]!;
      const started = performance.now();
      try {
        const ran = await runDoor(door, args, req.headers, deps);
        out[i] = { s: 200, b: ran.result };
        for (const c of ran.cookies) cookies.set(c.split("=")[0]!, c);
      } catch (err) {
        (deps.log ?? console.error)(`[door] server error door=${door.name} (batch) ${describeError(err)}`);
        out[i] = { s: 500, b: { error: "server" } };
      }
      deps.meter?.({ door: door.name, ms: performance.now() - started, outBytes: JSON.stringify(out[i]!.b).length, status: out[i]!.s });
    }
  };
  // 한 요청 안에서도 DB 연결 몇 개를 같이 써요(lib/server/db.ts의 max와 같은 수 — 넘으면 연결을 기다려요)
  await Promise.all(Array.from({ length: Math.min(DOOR_BATCH.parallel, calls.length) }, worker));
  const headers = new Headers(HEADERS);
  for (const c of cookies.values()) headers.append("set-cookie", c);
  return new Response(JSON.stringify({ r: out }), { status: 200, headers });
}
