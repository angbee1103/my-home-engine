import "server-only";
import type { Viewer } from "@/lib/auth/types";
import type { DelegateKey } from "@/lib/config/keys";
import { DELEGATE_KEYS } from "@/lib/config/keys";
import type { Fail, Result } from "@/lib/data/types";
import type { Db, Tx } from "./db";
import type { PassOps } from "./passes";
import type { Store } from "./storage";

/**
 * 서버 문의 공통 틀(25 문서 6장 B0) — 문 하나는 늘 같은 차례로 돌아요.
 *
 *   ① 누구인가(로그인 표시 → 역할 · 맡은 것을 그때그때 DB에서) → ② 값 검사 → ③ 문의 일(읽고 → `can()` → 쓰기)
 *   → ④ 한 번에 되거나 통째로 안 되거나 → ⑤ 답
 *
 * 문을 만드는 사람이 지킬 것(틀이 강제하는 것):
 * - 문의 일(`run`)은 **거래(트랜잭션) 하나** 안에서 돌아요. 답이 `{ ok: false }`이거나 오류가 나면 그 안에서 쓴 것은
 *   통째로 없던 일이 돼요(D7 R18 · E7). 반쯤 된 모습이 남을 수 없어요.
 * - 실패해도 남아야 하는 것(틀린 횟수 세기 — "먼저 올리고 나서 확인" X1-18)은 문의 일보다 **앞에서**(`guard`) 해요.
 *   거래를 열기 전에 바로 저장돼서, 문이 거절로 끝나도 사라지지 않아요. 거래를 쥔 채로 다른 연결을 기다리는 일이
 *   없어서, 한꺼번에 몰려도 서로 기다리다 멈추지 않아요(B0 실험에서 실제로 멈추는 것을 보고 이 모양으로 정함 — D10 3장).
 * - 읽기 문은 "읽기만 · 한 순간의 모습"으로 돌아요(가져오기가 도는 동안에도 반만 섞인 모습을 안 봐요 — D7 R22).
 * - 읽기 문은 처음 값으로 **"그 사람으로 내려가서"** 읽어요(안쪽 읽기 역할 — D10 B1). 그 거래에서는 DB의 읽기 규칙이
 *   지금 보는 사람 몫만 내줘요. 문이 조건을 빠뜨려도 못 볼 줄은 안 나와요. 규칙이 없는 표(아무도 못 읽는 자리)는
 *   이 모습으로는 못 읽어서, 그런 표를 봐야 하는 읽기 문만 `reads: "server"`를 적어요(적은 까닭을 문에 한 줄).
 *   쓰기 문은 늘 서버 그대로 돌아요(쓰기는 서버만 해요) — 그래서 쓰기 문의 읽기는 `can()`이 지켜요.
 * - 권한은 화면과 같은 함수 `can()`(lib/auth/can.ts)에 물어요. 문 안에서 역할을 직접 견주지 않아요.
 * - 값 검사는 화면과 같은 함수(lib/data/validate.ts 등)를 써요. 틀리면 `invalid`.
 * - 누가 보냈는지는 틀이 정해요. 문은 "누구" 값을 인자로 받지 않아요(E3 · X1-73).
 */

/** 손님 — 로그인 표시가 없거나 못 믿을 때는 늘 가장 좁은 쪽 */
export const GUEST: Viewer = Object.freeze({
  id: null,
  role: "guest",
  delegate: Object.freeze(Object.fromEntries(DELEGATE_KEYS.map((k) => [k, false])) as Record<DelegateKey, boolean>),
  keepLogin: false,
});

/**
 * 로그인 표시를 다루는 길(D10 2장 ① · B2) — 쓰기 문만 써요. 쿠키는 **문이 됨으로 끝났을 때만** 브라우저에 가요
 * (거절 · 없음으로 끝나면 DB의 줄과 함께 없던 일).
 */
export type SessionOps = {
  /** 이 기기를 그 사람으로 로그인시켜요(이 기기의 옛 로그인은 끝) · keep = "이 기기에서 로그인 유지" */
  start(memberId: string, keep: boolean): Promise<void>;
  /** 이 기기의 로그인을 끝내요(로그아웃) */
  end(): Promise<void>;
  /** 그 사람의 **모든 기기** 로그인을 끝내요(비밀번호를 바꿈 · 내보냄 · 나감 — 다음 요청부터 바로 손님 · D2 2-4) */
  endAll(memberId: string): Promise<void>;
  /**
   * 이 기기의 로그인 줄(지문 · 로그인 유지를 켰나) — 없으면 null(손님). 기기 알림 기기 줄을 이 로그인에 매어 둘 때(B13 · X1-14).
   * 이 요청에서 로그인을 바꿨으면(start · end) 바뀐 뒤의 값이에요.
   */
  current(): { hash: string; keep: boolean } | null;
};

export type DoorCtx = {
  /** 지금 보는 사람 — 이 요청에서 DB로 새로 읽은 값(D2 12장 A) */
  viewer: Viewer;
  /** 이 문의 거래. 문의 읽기 · 쓰기는 전부 이것으로 */
  tx: Tx;
  /** 서버 시계(문이 `new Date()`를 따로 부르지 않게 — 한 요청 안의 "지금"은 하나) */
  now: Date;
  /** 저장이 끝난 뒤에 할 일(옛 파일 지우기 등). 거래가 없던 일이 되면 하지 않아요. 답을 보내기 전에 끝내요 */
  afterCommit(fn: (db: Db) => Promise<void>): void;
  /**
   * 저장이 끝난 뒤 · **답을 보낸 뒤에** 해도 되는 일(기기 알림 보내기 — B13). 거래가 없던 일이 되면 하지 않아요.
   * 서버(Vercel)는 답을 보낸 뒤에도 이 일이 끝날 때까지 기다려 줘요(Next의 after). 시험은 답 전에 끝내요(같은 차례로 보려고).
   * 실패해도 문의 답은 그대로예요(서버 기록에 한 줄).
   */
  later(fn: (db: Db) => Promise<void>): void;
  /** 로그인 표시(쓰기 문만) */
  session: SessionOps;
  /** 비밀번호 글의 통과표(쓰기 문만 — 글 비밀번호 풀기 · 로그아웃 · lib/server/passes.ts) */
  pass: PassOps;
  /** 앞 걸음(guard)이 적어 둔 것(남은 횟수 등) */
  pre: Readonly<Record<string, unknown>>;
  /** 요청의 머리말(접속한 곳 — 세는 열쇠에만) */
  headers: Headers;
  /** 사진 저장소(R2 · B5) — 부를 때 값이 없으면 오류(= "서버 오류" 한 가지 답) */
  store(): Store;
};

/** 문의 일보다 앞에서 도는 걸음(거래 밖)이 받는 것 — 아직 "누구인가"를 읽기 전이에요 */
export type GuardCtx = {
  /** 물음 하나가 바로 저장되는 길(거래 아님) */
  db: Db;
  headers: Headers;
  now: Date;
  /** 문의 일에 넘길 것(남은 횟수 등) — 문은 `ctx.pre`로 읽어요 */
  note: Record<string, unknown>;
  /**
   * (B5) 앞 걸음에서 "누구인가"가 필요할 때 — 문의 일이 거래 안에서 **다시** 읽어 권한을 정해요(이 값은 미리 보는 것뿐).
   * 오래 걸리는 일(올린 사진 확인 · 사본 만들기)을 거래를 쥔 채로 하지 않으려고 둬요(D10-B5).
   */
  viewer(): Promise<Viewer>;
  store(): Store;
};

export type InputCheck<In> = { ok: true; value: In } | { ok: false; fail: Fail };

export type Door<In = unknown, Out = unknown> = {
  /** 문 이름 — 가짜 문(lib/data/fake) · 브라우저 쪽 문(lib/data/server)과 같은 이름 */
  name: string;
  /** 읽기만 하나(read) · DB를 바꾸나(write) */
  mode: "read" | "write";
  /** 누가 부를 수 있나: anyone = 손님도(문 안에서 can()이 거름) · signed_in = 로그인한 사람만(손님은 틀이 바로 거절 — D7 L3) */
  open: "anyone" | "signed_in";
  /**
   * (읽기 문만) 어떤 모습으로 읽나 — 안 적으면 viewer.
   * - viewer = 그 사람으로 내려가서(안쪽 읽기 역할 · DB의 읽기 규칙이 한 번 더 거름)
   * - server = 서버 그대로(규칙이 없는 표를 봐야 할 때만 — 설치 상태 · 연결 점검 · 휴지통 목록 · 서버가 걸러 주는 목록).
   *   이때는 `can()`과 문이 고르는 칸이 유일한 겹이라, 정답지 줄(api)을 꼭 같이 둬요.
   */
  reads?: "viewer" | "server";
  /**
   * 홈이 준비되지 않았을 때(설치 전 · 주인 줄이 없음)도 여는 문인가 — 안 적으면 그때는 늘 "없음"(D7 S3 · S15 · X1-08).
   * 설치 상태 · 설치 세 걸음 · 로그아웃만 적어요(가짜 문의 OPEN_WHEN_NOT_READY와 같은 넷).
   */
  beforeReady?: true;
  /** 브라우저가 보낸 인자 목록을 검사해서 문이 쓸 모양으로. 화면 검사를 건너뛰고 보낸 값도 여기서 걸려요(D7 L5) */
  input(args: readonly unknown[]): InputCheck<In>;
  /**
   * (있을 때만) 문의 일보다 앞에서 · 거래 밖에서 도는 걸음 — 틀린 횟수를 **먼저 올리고** 한도를 넘었으면 거절을 돌려줘요(X1-18).
   * 여기서 쓴 것은 문이 어떻게 끝나든 남아요. 거절을 돌려주면 문의 일은 돌지 않아요.
   */
  guard?(pre: GuardCtx, input: In): Promise<Fail | null>;
  /**
   * (있을 때만 · 읽기 문의 viewer 모습) 그 사람으로 **내려가기 전에** 서버 모습으로 미리 셈하는 걸음 — 같은 거래 안이에요.
   * 돌려준 값은 이름이 `app.w_`로 시작하는 거래 안 설정이 되고(DB의 읽기 규칙이 써요), keep에 둔 것은 문의 일이 `ctx.pre`로 읽어요.
   * W5-①: 볼 수 있는 장소의 방(`app.w_seen`) — 셈하지 않은 문은 그런 방을 못 봐요(닫힌 쪽이 기본 · D11-W5-1 6장 2번).
   */
  prep?(ctx: DoorCtx, input: In, keep: Record<string, unknown>): Promise<Record<string, string>>;
  run(ctx: DoorCtx, input: In): Promise<Result<Out>>;
};

/** 목록에 담긴 문 — 인자의 모양은 문마다 달라서, 목록에서는 "모르는 모양"으로 다뤄요(`input`이 검사한 값만 `run`에 가요) */
export type AnyDoor = Door<unknown, unknown>;

/** 문 하나를 만들어요(형만 맞춰 주는 도우미) */
export function defineDoor<In, Out>(door: Door<In, Out>): AnyDoor {
  return door as AnyDoor;
}

/** 만든 문의 목록 — 이름으로 찾아요. 정답지(tests/access)가 이 목록과 맞는지 시험이 봐요(D7 L3) */
export type DoorList = Readonly<Record<string, AnyDoor>>;

/**
 * "누구인가"를 읽은 결과(B2) — 문 틀이 요청마다 거래 안에서 한 번 읽어요(lib/server/session.ts의 resolveWho).
 * - ready = 홈이 준비됐나(주인이 한 명 있음)
 * - session = 살아 있는 로그인 표시의 줄(없으면 손님) · stale = 쿠키는 왔는데 맞는 줄이 없음(지워 줘요)
 */
export type Who = {
  viewer: Viewer;
  ready: boolean;
  session: { hash: string; memberId: string; keep: boolean; lastAt: Date } | null;
  stale: boolean;
};
export type ViewerResolver = (tx: Tx, headers: Headers, now: Date) => Promise<Who>;
/** 시험용: 늘 그 사람(로그인 표시 없이) · 홈은 준비됨 */
export const fixedViewer =
  (viewer: Viewer): ViewerResolver =>
  async () => ({ viewer, ready: true, session: null, stale: false });
export const guestOnly: ViewerResolver = fixedViewer(GUEST);

export const FORBIDDEN: Fail = { ok: false, error: "forbidden" };
export const NOT_FOUND: Fail = { ok: false, error: "notfound" };
export const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", ...(fields.length ? { fields } : {}) });
