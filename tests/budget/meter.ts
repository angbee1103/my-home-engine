import type { Sql, TransactionSql } from "postgres";

/**
 * 예산 재는 틀(24 문서 5-1 · 25 문서 2장 7번) — 문 하나 · 화면 하나가 "서버를 몇 번 부르고 DB에서 얼마나 받았나"를 세요.
 *
 * - 서버 호출 수 · 나간 크기: 문 틀(lib/server/handle.ts)의 `meter` 자리에 `doorMeter().meter`를 끼워요.
 * - DB에서 받은 양: DB 연결을 `meteredDb()`로 감싸면, 물음마다 돌아온 줄을 JSON으로 잰 크기를 더해요.
 *   (DB가 실제로 보내는 바이트와 똑같지는 않고 같은 자릿수의 어림이에요. 진짜 값은 Supabase 사용량 화면과 견줘요 — B16)
 * - 예산 숫자(제안값)는 아래 BUDGET. 묶음마다 그 묶음 화면의 예산 시험을 넣고, 넘으면 시험이 떨어져요.
 *   지난 사고("11MB를 매번 받기")는 여기서 바로 걸려요.
 */
export const KB = 1024;

/** 24 문서 5-1의 제안값 — 첫 실측(B4) 뒤 확정해서 D10에 적어요 */
export const BUDGET = {
  /** 화면 하나 열기(목록 · 글 보기) */
  screen: { calls: 5, dbBytes: 100 * KB, dbBytesAvg: 30 * KB },
  /**
   * 들어올 때(주소창 · 새 탭 · 앱을 새로 열 때) — 화면 틀의 문(누구인가 · 홈 · 설치 상태 · 게시판 목록 · 테마 · 위젯 목록 · 종 숫자 ·
   * 알림 설정 · 보안 띠)과 그 화면의 문을 합쳐 문은 13개까지지만(doors), 브라우저 쪽 문이 읽기 문을 한 번에 묶어 보내서(DOOR_BATCH ·
   * B16) **서버에 가는 요청은 requests번까지**(앞 문의 답을 보고 다음 문을 부르는 차례가 있어 묶음이 몇 번으로 나뉘어요).
   * 그 뒤 홈 안에서 옮길 때는 그 화면의 문만(screen) 불러요. B16에 진짜 화면으로 재서 정함(D10-B16).
   */
  entry: { doors: 13, requests: 6 },
  /** 홈 첫 화면 — 처음 / 같은 날 다시 */
  home: { calls: 5, dbBytes: 60 * KB, dbBytesAgain: 10 * KB },
  /** 버튼 한 번 */
  action: { calls: 2, dbBytes: 20 * KB },
  /** 켜 두기만 한 탭 1시간 */
  idleHour: { calls: 4, dbBytes: 10 * KB },
  /** TRPG 로그 열기(첫 화면) */
  logOpen: { calls: 3, dbBytes: 200 * KB },
  /** 제어판 화면(주인 · 공동 작성자만 · 드물게) — 탭 머리의 숫자 배지(게시판 · 가입 방식 · 맡기기 · 백업) 넷을 같이 받아요(B16 실측) */
  admin: { calls: 6, dbBytes: 100 * KB },
} as const;

export type Used = { calls: number; outBytes: number; dbBytes: number; queries: number; ms: number; byDoor: Record<string, number> };

export function doorMeter() {
  const used: Used = { calls: 0, outBytes: 0, dbBytes: 0, queries: 0, ms: 0, byDoor: {} };
  return {
    used,
    meter(m: { door: string; ms: number; outBytes: number; status: number }) {
      used.calls += 1;
      used.outBytes += m.outBytes;
      used.ms += m.ms;
      used.byDoor[m.door] = (used.byDoor[m.door] ?? 0) + 1;
    },
    onRows(bytes: number) {
      used.queries += 1;
      used.dbBytes += bytes;
    },
    reset() {
      Object.assign(used, { calls: 0, outBytes: 0, dbBytes: 0, queries: 0, ms: 0, byDoor: {} });
    },
  };
}

/** DB 연결을 감싸서, 물음의 답(줄)이 돌아올 때마다 크기를 알려 줘요. 거래(begin) 안의 물음도 같이 세요 */
export function meteredDb<T extends Sql | TransactionSql>(sql: T, onRows: (bytes: number) => void): T {
  const wrapQuery = (q: unknown): unknown => {
    if (!q || typeof (q as { then?: unknown }).then !== "function") return q;
    return new Proxy(q as object, {
      get(target, prop, receiver) {
        if (prop === "then") {
          return (ok?: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
            (target as Promise<unknown>).then((rows) => {
              if (Array.isArray(rows)) onRows(Buffer.byteLength(JSON.stringify(rows), "utf8"));
              return ok ? ok(rows) : rows;
            }, bad);
        }
        const v = Reflect.get(target, prop, receiver);
        return typeof v === "function" ? v.bind(target) : v;
      },
    });
  };
  return new Proxy(sql, {
    apply(target, thisArg, args) {
      return wrapQuery(Reflect.apply(target as never, thisArg, args));
    },
    get(target, prop, receiver) {
      if (prop === "begin") {
        return (...args: unknown[]) =>
          (target as Sql).begin(...(args.map((a) => (typeof a === "function" ? (tx: TransactionSql) => (a as (t: TransactionSql) => unknown)(meteredDb(tx, onRows)) : a)) as [never]));
      }
      const v = Reflect.get(target, prop, receiver);
      return typeof v === "function" ? v.bind(target) : v;
    },
  }) as T;
}

/** 예산과 견주기 — 넘은 것을 쉬운 말로 돌려줘요(빈 목록이면 통과) */
export function overBudget(used: Used, budget: { calls: number; dbBytes: number }, what: string): string[] {
  const out: string[] = [];
  if (used.calls > budget.calls) out.push(`${what}: 서버를 ${used.calls}번 불렀어요(예산 ${budget.calls}번) — ${Object.entries(used.byDoor).map(([k, n]) => `${k}×${n}`).join(" · ")}`);
  if (used.dbBytes > budget.dbBytes) out.push(`${what}: DB에서 ${Math.round(used.dbBytes / KB)}KB를 받았어요(예산 ${Math.round(budget.dbBytes / KB)}KB)`);
  return out;
}
