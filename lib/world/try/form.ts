/**
 * 시험 플레이가 주고받는 모양(W9-⑤-나 · 시안 11-7 › 시험 플레이 · D11-W9-5 5장).
 *
 * **GM의 브라우저에서 돌아요.** 세계의 자료를 시작할 때 한 번 받고(TryBase), 그 뒤로는 서버를 안 불러요 → 진짜 세계에 흔적이 남을 길이 없어요(P17).
 */
import type { EntryOpen, FlagRow } from "../blockEdit/form";
import type { Act } from "../engine/run";
import type { RigJudge, RigPick } from "../engine/rig";
import type { Sheet } from "../engine/types";
import type { Scores } from "../types";
import type { BarKey, ListKind, WorldStatus } from "../keys";
import type { Raw } from "../kit/raw";
import type { ToolPut } from "../tool/form";

/** 목록의 한 줄 — 스킬은 캐릭터의 것이라 안 실어요(복사할 때 그 캐릭터 것만) */
export type TryRow = { id: string; kind: ListKind; name: string; data: unknown; hidden: boolean; draft: boolean };
/** 세계의 자료 한 벌 — GM 쪽에게만(Y212). next = 목록이 더 남았으면 이어 받을 자리 */
export type TryBase = {
  id: string; status: WorldStatus; sysName: string; day: number;
  /** 세계 설정의 규칙 묶음 그대로(GM이 세계 설정 화면에서 보는 것) */ rules: unknown;
  list: TryRow[]; next: number | null;
  places: Raw[]; links: Raw[]; entries: EntryOpen[]; flags: FlagRow[];
  /** 지금 켜진 세계 플래그 · 지어진 시설(시설 · 장소 · 레벨) */ on: string[]; lvs: [string, string, number][];
  /** 복사할 수 있는 캐릭터(진행 중 · 쉬는 중인 세계만) */ chars: { id: string; n: string; by: string; dead: boolean }[];
};
/** 복사한 캐릭터 한 명 — 지금 값 그대로 · flow · dayN = 그 값이 센 세계의 시계(시험의 시계로 옮길 때 써요) */
export type TryChar = { sheet: Sheet; skills: Raw[]; flow: number; dayN: number; flags: string[] };

export const JUDGES = ["roll", "ok", "fail", "ask"] as const;
export const LUCKS = ["roll", "ask"] as const;
/** 판정 · 확률을 어떻게 — 시험 중에도 바꿀 수 있어요 */
export type How = { judge: (typeof JUDGES)[number]; luck: (typeof LUCKS)[number] };
export const WHOS = ["even", "set", "copy"] as const;
export type TrySetup = How & {
  /** 시작 장소(빈 글 = 장소 없는 방) · 바로 누를 진입(빈 글 = 고르지 않음) */ place: string; entry: string;
  who: (typeof WHOS)[number]; mates: number;
  stats: Scores; bars: Partial<Record<BarKey, number>>; bag: { item: string; g: number | null; n: number }[];
  copy: string;
  day: number; tz: number; /** 시설 → 레벨(0 = 안 지음) */ lv: Record<string, number>; /** 켜 둘 플래그 */ on: string[];
};

/** 시험의 캐릭터 번호 — 누르는 사람 하나와 동료 셋 */
export const ME = "try-me";
export const MATES = ["try-a", "try-b", "try-c"] as const;

/** 시험에서 하는 일 하나 */
export type TryReq =
  | { t: "press"; entry: string; char: string; force?: boolean }
  | { t: "answer"; block: string; act: Act; char: string | null }
  /** 변이한 캐릭터와 전투 — gm = 묻지 않고 바로 시작 */
  | { t: "mut"; me: string; to: string[]; gm: boolean }
  | { t: "tick" } | { t: "end" } | { t: "timer" }
  /** 시간 보내기 — ms만큼 */
  | { t: "wait"; ms: number }
  | { t: "move"; to: string; force?: boolean }
  | { t: "use"; char: string; row: string; to: string[]; n: number } | { t: "equip"; char: string; row: string } | { t: "off"; char: string; row: string } | { t: "toss"; char: string; row: string; n: number }
  | { t: "draw"; line: string; char: string }
  /** 옆 칸에서 바로 바꾸기 — 캐릭터의 값 / 세계의 값 */
  | { t: "put"; puts: ToolPut[] } | { t: "flag"; key: string; on: boolean } | { /** 쓴 진입 횟수 */ t: "cnt"; key: string; to: number } | { t: "day"; to: number } | { t: "tz"; to: number } | { t: "lv"; fac: string; to: number } | { t: "mates"; n: number } | { t: "pair"; a: string; b: string; on: boolean };

/** GM이 정해야 이어지는 것("매번 고르기") */
export type Asked = { t: "judge"; x: RigJudge } | { t: "pick"; x: RigPick };
/** 한 요청에서 굴리고 정한 것의 기록 — 정할 것이 나오면 여기까지 적어 두고, 답을 보탠 뒤 처음부터 다시 돌려요(같은 주사위로) */
export type Cell = { r: number } | { j: "roll" | "ok" | "fail" } | { p: number | null };
