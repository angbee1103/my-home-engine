import "server-only";
import type { Tx } from "@/lib/server/db";
import { LOCK_MAX, REQ_TICKET } from "../limits";

/**
 * 세계형의 "동시에 눌러도 한 번만" 틀(28 문서 6-3 · D6a 12장 · D6b 12장 · D11 6장 "잠금의 차례" · 실험 V2-3 — 결과는 D11-W0-3).
 *
 * 세계 문(이름이 `w_`로 시작하는 서버 문)은 V1의 문 틀 그대로 **문 하나 = 거래 하나**로 돌고, 그 거래 안에서 아래 셋만으로 "한 번만"을 지켜요.
 *
 * 1. **요청 번호표**(`claimRequest`) — 같은 요청이 두 번 와도(두 번 누름 · 끊겨서 다시 보냄) 일은 한 번만.
 * 2. **잠금의 차례**(`lockInOrder`) — 여러 줄을 같이 바꾸는 문은 늘 같은 차례로 잠가요. 거꾸로 잠그는 문이 없어야 서로 기다리다 멈추지 않아요.
 * 3. **조건부 고치기** — "지금 값이 내가 본 그 값일 때만"(`update … where day = :seen`). 0줄이 바뀌면 늦은 쪽이에요.
 *    (이건 물음 한 줄이라 도우미가 없어요. 문이 직접 써요.)
 *
 * 잠금의 차례(D11 6장 + W0-③에서 굳힌 것):
 *   ① 세계 줄 → ② 방(번호 작은 것부터) → ③ 캐릭터(번호 작은 것부터) → ④ 그 밖(표 이름 → 번호 차례)
 * - **세계 줄(`w_worlds`)은 "세계 줄을 고치는 문"만 잠가요**(진행 상태 · 자리 세기 · GM 넘기기 · 설정 저장). 그런 문은 세계 줄을 맨 먼저 잠가요.
 * - 흐름 도중에 바뀌는 세계 값(일차 · 세계 범위 플래그 · 세계 전체 횟수 · 상점 재고 · 공동 창고)은 세계 줄에 두지 않고 "그 밖"의 표에 둬요.
 *   방을 잠근 흐름이 나중에 세계 줄을 잠그면 차례가 거꾸로 돼서(방 → 세계), 세계 줄을 먼저 잠그는 문과 서로 기다리게 돼요.
 * - 대화 글 보내기처럼 방 하나만 바꾸는 문은 세계 줄을 **나눠 쥐고**(for share — 서로는 안 기다려요) ②를 잠가요(W2-① · rooms.ts의 lockRoom).
 *   나눠 쥐는 까닭: 완결 · 나가기처럼 세계 줄을 고치는 문과는 차례대로 서야 해서("완결과 동시에 보낸 글" — R8).
 */

/** 번호표의 모양(글자 수 · 글자 종류만 봐요) */
export function isRequestKey(raw: unknown): raw is string {
  return typeof raw === "string" && raw.length >= REQ_TICKET.keyMin && raw.length <= REQ_TICKET.keyMax && /^[A-Za-z0-9_-]+$/.test(raw);
}

export type Claim =
  /** 처음 온 요청 — 일을 하고, 끝나면 `finishRequest`로 답을 적어요 */
  | { fresh: true }
  /** 이미 끝난 요청이 다시 옴 — 일을 하지 않고 그때의 답을 돌려줘요(답이 너무 커서 안 적었으면 result는 null) */
  | { fresh: false; result: unknown | null }
  /** 같은 번호표를 다른 문에 들고 옴 — 값이 틀린 요청으로 다뤄요 */
  | { fresh: false; mismatch: true };

/**
 * 번호표를 내요. **문의 거래 안에서 · 다른 일보다 먼저** 불러요.
 *
 * - 처음이면 줄이 생기고 `{ fresh: true }`.
 * - 같은 번호표의 요청이 **지금 돌고 있으면**(아직 거래가 안 끝남) 그 거래가 끝날 때까지 기다렸다가, 끝난 뒤의 답을 돌려줘요
 *   (앞 요청이 없던 일로 끝났으면 줄도 사라져서 이 요청이 처음이 돼요 — "반쯤 된 요청"이 없어요).
 * - 문이 거절 · 오류로 끝나면 거래와 함께 줄도 없던 일이 돼서, 같은 번호표로 다시 해 볼 수 있어요.
 */
export async function claimRequest(tx: Tx, memberId: string, key: string, door: string): Promise<Claim> {
  const made = await tx`
    insert into app.w_requests (member_id, key, door) values (${memberId}, ${key}, ${door})
    on conflict (member_id, key) do nothing
    returning 1 as made`;
  if (made.length) return { fresh: true };
  const [row] = await tx`select door, result from app.w_requests where member_id = ${memberId} and key = ${key}`;
  // 넣기가 "이미 있음"으로 끝났으면 앞 요청은 이미 저장이 끝난 것이라 줄은 늘 보여요(읽기는 한 문장마다 새 모습 — read committed)
  if (!row) return { fresh: true };
  if (row.door !== door) return { fresh: false, mismatch: true };
  return { fresh: false, result: row.result ?? null };
}

/** 처음 온 요청이 됨으로 끝날 때 답을 적어 둬요(작은 답만 — 큰 답은 안 적고, 다시 온 요청은 "이미 됐어요"로 답해요) */
export async function finishRequest(tx: Tx, memberId: string, key: string, result: unknown): Promise<void> {
  const text = JSON.stringify(result ?? null);
  if (Buffer.byteLength(text, "utf8") > REQ_TICKET.resultBytes) return;
  // 값은 DB 라이브러리의 JSON 길로(글자로 바꾼 것을 ::jsonb로 넣으면 한 번 더 글자로 싸여 "글자 하나"가 들어가요 — W0-③ 실험에서 찾음)
  // 크기는 DB가 재는 것으로 한 번 더 봐요 — 숫자 · 짧은 칸이 많은 답은 글자로는 작아도 DB에는 더 크게 들어가서 표의 검사에 걸려요(W3-①에서 찾음)
  const json = tx.json((result ?? null) as never);
  await tx`update app.w_requests set result = ${json} where member_id = ${memberId} and key = ${key} and pg_column_size(${json}::jsonb) <= ${REQ_TICKET.resultBytes}`;
}

/** 오래된 번호표 지우기(날마다 도는 일의 만료 정리가 불러요 — W1-①에서 이음). 지운 줄 수를 돌려줘요 */
export async function pruneRequests(tx: Tx, now: Date): Promise<number> {
  const before = new Date(now.getTime() - REQ_TICKET.keepHours * 3_600_000);
  const rows = await tx`delete from app.w_requests where created_at < ${before} returning 1 as n`;
  return rows.length;
}

/** "그 밖"의 줄(④) — 표 이름(방 이름 없이 · `w_`로 시작)과 번호 */
export type ExtraLock = { table: string; id: string };

export type LockSpec = {
  /** ① 세계 줄 — 세계 줄을 고치는 문만 적어요 */
  world?: string | null;
  /** ② 방 */
  rooms?: readonly string[];
  /** ③ 캐릭터 */
  chars?: readonly string[];
  /** ④ 그 밖(표 이름 → 번호 차례로 잠가요) */
  extra?: readonly ExtraLock[];
};

export type Locked = {
  /** 잠근 세계 줄이 있었나(없는 번호면 false) */
  world: boolean;
  /** 실제로 있어서 잠근 방 · 캐릭터 번호(없는 번호는 빠져요 — 문이 "없음"으로 답해요) */
  rooms: string[];
  chars: string[];
  extra: ExtraLock[];
};

const TABLE_NAME = /^w_[a-z0-9_]{1,56}$/;
const uniqSorted = (ids: readonly string[] | undefined): string[] => [...new Set(ids ?? [])].sort();

/**
 * 여러 줄을 **정해진 차례로** 잠가요(거래가 끝날 때 풀려요).
 * 한 문에서 한 번만 불러요 — 잠근 뒤에 "앞 차례"의 줄을 또 잠그면 차례가 깨져요(그런 문은 처음에 같이 적어요).
 */
export async function lockInOrder(tx: Tx, spec: LockSpec): Promise<Locked> {
  const rooms = uniqSorted(spec.rooms);
  const chars = uniqSorted(spec.chars);
  const extra = [...new Map((spec.extra ?? []).map((e) => [`${e.table}\u0000${e.id}`, e])).values()].sort((a, b) => (a.table === b.table ? (a.id < b.id ? -1 : a.id > b.id ? 1 : 0) : a.table < b.table ? -1 : 1));
  if (rooms.length > LOCK_MAX.rooms || chars.length > LOCK_MAX.chars || extra.length > LOCK_MAX.extra) throw new Error("lock: too many rows");
  for (const e of extra) if (!TABLE_NAME.test(e.table) || e.table === "w_worlds" || e.table === "w_rooms" || e.table === "w_characters") throw new Error("lock: bad extra table");

  const out: Locked = { world: false, rooms: [], chars: [], extra: [] };
  if (spec.world) {
    const got = await tx`select id from app.w_worlds where id = ${spec.world} for update`;
    out.world = got.length > 0;
  }
  // 번호 차례로 한 줄씩 잠가요(한 물음에 정렬 + 잠금을 같이 쓰면 잠그는 차례를 DB의 계획에 맡기게 돼서, 차례를 코드가 쥐어요)
  for (const id of rooms) {
    const got = await tx`select id from app.w_rooms where id = ${id} for update`;
    if (got.length) out.rooms.push(id);
  }
  for (const id of chars) {
    const got = await tx`select id from app.w_characters where id = ${id} for update`;
    if (got.length) out.chars.push(id);
  }
  for (const e of extra) {
    // 표 이름은 위에서 모양(w_ + 영어 소문자 · 숫자 · 밑줄)을 확인한 것만 — 값은 물음에 이어 붙지 않아요
    const got = await tx`select 1 as ok from ${tx(`app.${e.table}`)} where id = ${e.id} for update`;
    if (got.length) out.extra.push(e);
  }
  return out;
}

/** 거래가 "서로 기다리다 멈춤"(DB가 한쪽을 끊음 — 40P01)이나 "차례 충돌"(40001)로 끝났나 — 이런 오류는 한 번 더 해 보면 돼요 */
export function isRetryable(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  return code === "40P01" || code === "40001";
}
