/**
 * 정답지의 모양(D7 13장 A · 25 문서 2장 1번) — "되면 안 되는 일"을 한 줄씩.
 *
 * 한 줄 = 누가 · 무슨 일을 · 무엇에 · 어느 길로 · 바른 답.
 * 묶음을 시작하면 그 묶음의 줄을 **표와 문을 만들기 전에** 먼저 옮겨요(떨어지는 시험이 먼저 생겨요).
 */

/** 나오는 사람(D7 3장). everyone = 주인을 포함해 아래 모두 · outside = 바깥 열쇠의 역할 그대로(사람과 상관없음) */
export const PEOPLE = ["guest", "pending", "rejected", "world_only", "member1", "member2", "co", "co2", "owner", "left"] as const;
export type Person = (typeof PEOPLE)[number];
export type Who = Person | "everyone" | "outside";

/**
 * 세계 안의 자리(D7 13장 A · D11 15장) — 세계형(V2) 줄에서 "누가"에 덧붙여요(홈의 역할은 문 앞에서만 보니까 — D6a 2장 3번).
 * gm = GM · cogm = 공동 GM · in_room = 그 방에 든 참여자 · out_room = 그 방에 없는 참여자 · dead = 사망 관전 ·
 * invited = 초대만 받음(승인 기다림 · 거절됨 포함) · watcher = 구경꾼
 */
export const WORLD_SEATS = ["gm", "cogm", "in_room", "out_room", "dead", "invited", "watcher"] as const;
export type WorldSeat = (typeof WORLD_SEATS)[number];

/**
 * 어느 길로 해 보나(D7 2장 2번 "세 군데가 같은 답" + 25 문서 2장 2번 "가짜 문과 서버 문도 같은 답")
 * - rls  = 바깥 열쇠의 역할로 표를 직접(자료 길이 하는 것과 같은 일을 DB 안에서) — V1의 정답은 누구든 0(D10 2장 ④)
 * - inner = 서버가 "그 사람으로 내려가서"(안쪽 읽기 역할) 표를 읽을 때 — 잠금 규칙이 그 사람 몫만 내주는지(D10 B1)
 * - api  = 서버 문(POST /api/door/…)
 * - can  = 화면용 권한 함수 can()
 * - fake = 가짜 문(같은 줄을 가짜 문에도 돌려 두 문이 같은 답인지)
 * - meta = 사람이 아니라 목록끼리 견주는 줄(L2 · L3 · L4)
 */
export type Via = "rls" | "inner" | "api" | "can" | "fake" | "meta";

/**
 * 바른 답(D7 3장)
 * - ok = 됨 · denied = 거절(DB가 그대로) · notfound = 없음(진짜 없는 것과 똑같은 답) · blocked = 보이되 막힘
 * - absent = 응답 어디에도 그 내용이 없음(표식 낱말 0번) · rows0 = 표를 직접 읽어도 0줄(거절도 0줄로 쳐요)
 * - own = 자기 몫만(남의 줄 0 · 자기 줄은 읽힘)
 */
export type Expect = "ok" | "denied" | "notfound" | "blocked" | "absent" | "rows0" | "own";

export type Line = {
  /** D7(+ D8 17장 S · 19-4 X · D9 5장 · D10)의 줄 번호. 한 번호를 나눠 적으면 "B9-a"처럼 */
  id: string;
  /** 누가 — 한 사람 · 여럿(같은 답이어야 하는 사람들) · everyone(주인 포함 모두) · outside(바깥 열쇠의 역할 그대로) */
  who: Who | readonly Person[];
  /** 하려는 일 — 서버 문 이름, 또는 표에 바로: table.select · table.write */
  action: string;
  /** 무엇에 — "table:app.이름" · "table:*"(모든 표) · "table:app.이름#갈래"(그 표의 어느 줄들) · "door:*" · "post:…"(시험 자료의 이름) */
  target: string;
  via: Via[];
  expect: Expect;
  /** 못 볼 사람의 응답에 나오면 안 되는 표식 낱말(CANARY-번호) */
  leak?: string[];
  /** 공동 작성자의 맡기기 스위치(D7 13장 A): all · none · only:<열쇠> · except:<열쇠> */
  delegates?: "all" | "none" | `only:${string}` | `except:${string}`;
  /** (세계형 줄만) 세계 안의 자리 — 한 자리 · 여럿(같은 답이어야 하는 자리들). 홈의 역할(who)과 같이 적어요 */
  seat?: WorldSeat | readonly WorldSeat[];
  /** 쉬운 말 한 줄 — 실패했을 때 보고에 그대로 실어요 */
  say: string;
  /**
   * 어느 묶음에서 켰나(B0 ~ B16) · SEC1 = V1 보안 점검 1차에서 찾아 고친 것(27 문서 2장 — 해 보는 일은 tests/db/sec1.test.ts) · PUSH1 = 기기 알림 고침(29 문서)
   * 세계형은 W큰단계-차례(W0-3 · W1-1 …) — 계획은 worldPlan.ts
   */
  since: string;
};

/** 표마다 "누가 읽나 · 바깥 열쇠로 직접 읽는 길이 있나"(D9 6장이 넘긴 숙제 — B1에서 표 전체를 채워요) */
export type TableEntry = {
  /** 방.이름 */
  name: string;
  /** 서버 문을 거쳐 누가 읽나(쉬운 말) */
  readers: string;
  /** 바깥 열쇠로 직접 읽는 길 — V1은 전부 false(D10 2장 ④) */
  direct: boolean;
  /**
   * 안쪽 읽기 역할("그 사람으로 내려가서")이 읽는 표인가 — true면 읽기 규칙이 있고 db/exposed.json의 inner_select에 있어야 해요.
   * false = 서버 그대로만 읽는 자리(아무도 못 읽는 표 · 문이 can()으로만 거르는 표)
   */
  inner: boolean;
  since: string;
};

/**
 * 만들 표의 계획(25 문서 6장 B1 "표 전체 대조표") — 묶음마다 자기 표를 더할 때 여기 적힌 이름 · 읽는 사람을 따라요.
 * 계획에 없는 표를 만들려면 이 목록에 먼저 더해요(시험이 봐요). 글로 쓴 대조표는 프로젝트 문서 design/D10-B1-tables.md.
 */
export type TablePlan = {
  /** 표 이름(방 이름 없이) — 코드의 형(lib/data/types.ts) · D3 16장 A · D9 4장의 이름 그대로 */
  name: string;
  /** 어느 묶음이 만드나(홈 = B0 ~ B16 · 세계형 = W큰단계-차례) */
  bundle: string;
  /** 누가 읽나(쉬운 말) */
  readers: string;
  /** 읽는 길: inner = 그 사람으로 내려가서(읽기 규칙) · server = 서버 그대로(문이 can()으로 · 아무도 못 읽는 자리) · mixed = 둘 다(까닭은 readers에) */
  read: "inner" | "server" | "mixed";
  /** 홈 백업 파일에: in = 들어감 · part = 일부 칸만 · out = 안 들어감(D5 8-2 · D9 4-3 F21 ②) */
  backup: "in" | "part" | "out";
  /** 지우면 휴지통으로 가는 표인가("지운 때" 칸 — D3 10장) */
  trash: boolean;
  /** (있으면) 가짜 자료의 이 표를 서버에서는 이 표들에 담아요 — 그 표들은 계획에 따로 줄이 있어요(예: 로그 줄 → 묶음 · D10-B9) */
  as?: readonly string[];
};

/** 줄의 "누가"를 사람 목록으로 — everyone = 모두 · outside = 사람 없음(역할만) */
export function peopleOf(line: Pick<Line, "who">): readonly Person[] {
  if (line.who === "everyone") return PEOPLE;
  if (line.who === "outside") return [];
  return typeof line.who === "string" ? [line.who] : line.who;
}
