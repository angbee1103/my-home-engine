/**
 * 시험의 주사위(W9-⑤-나) — 엔진은 주사위가 나오자마자 이어 가서 중간에 멈출 수 없어요. 그래서 "매번 고르기"는 이렇게 해요:
 * 정할 것이 나오면 그 자리에서 그만두고(Ask) GM에게 물어요 → 답을 기록(Cell[]) 끝에 붙여 **같은 요청을 처음부터** 다시 돌려요. 앞에서 굴린 주사위는 기록에 있어서 그대로예요.
 */
import type { Kit } from "../engine/types";
import type { Asked, Cell, How } from "./form";

export class Ask extends Error {
  constructor(readonly asked: Asked) {
    super("ask");
  }
}
/** 1 ~ m에서 고르게 */
function die(m: number): number {
  const top = Math.floor(0x1_0000_0000 / m) * m;
  const box = new Uint32Array(1);
  do crypto.getRandomValues(box);
  while (box[0]! >= top);
  return (box[0]! % m) + 1;
}
export const dice = (n: number, m: number): number => Array.from({ length: n }, () => die(m)).reduce((a, x) => a + x, 0);

/** cells = 앞에서 굴리고 정한 것(돌리는 동안 이어 적어요) */
export function tapeOf(cells: Cell[], how: How, roll: (n: number, m: number) => number = dice): Pick<Kit, "roll" | "rig"> {
  let at = 0;
  const take = <T extends Cell>(is: (c: Cell) => c is T, make: () => T): T => {
    const had = cells[at];
    if (had && is(had)) return (at++, had);
    cells.length = at; // 기록과 어긋나면(생길 수 없는 일) 거기서부터 새로
    const made = make();
    cells.push(made);
    at++;
    return made;
  };
  return {
    roll: (n, m) => take((c): c is { r: number } => "r" in c, () => ({ r: roll(n, m) })).r,
    rig: {
      judge: (x) => {
        if (how.judge !== "ask") return how.judge;
        return take((c): c is { j: "roll" | "ok" | "fail" } => "j" in c, () => { throw new Ask({ t: "judge", x }); }).j;
      },
      pick: (x) => (how.luck === "roll" ? null : take((c): c is { p: number | null } => "p" in c, () => { throw new Ask({ t: "pick", x }); }).p),
    },
  };
}
