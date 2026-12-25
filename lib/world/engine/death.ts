/**
 * 사망(W8-① · D11 8-1 · 8-2) — 체력을 켠 세계에서 체력이 0이 되면 **그 자리에서** 사망이에요(전투 안팎 · 게이지 · 장소 효과 · 물건 모두 같은 규칙).
 * 든 방에 그대로 남아 읽기만 돼요. 물건 · 돈 · 유대는 그대로고 "이번 전투" 효과만 끝나요. 되살리는 것은 전멸 규칙(battle.ts) · 부활(W8-①-나).
 */
import { FT } from "../textBattle";
import type { Board } from "./run";
import { endOf } from "./sheet";
import type { Kit, Sheet } from "./types";

/** 살아 있는데 체력이 0인가 */
export const falls = (s: Sheet, kit: Pick<Kit, "rules">): boolean => s.alive && kit.rules.bars.hp.on && s.bars.hp <= 0;
export const die = (s: Sheet): Sheet => ({ ...endOf(s, "bat"), alive: false });

/** 판에서 체력이 0이 된 캐릭터를 모두 — 방에 한 줄씩. 사망한 사람이 있었으면 true */
export function reap(b: Board, kit: Kit): boolean {
  let any = false;
  for (const c of b.chars) {
    const s = b.sheets.get(c.id);
    if (!c.alive || !s || !falls(s, kit)) continue;
    b.sheets.set(c.id, die(s));
    c.alive = false;
    b.out.turned.add(c.id);
    b.out.died.push(c.id);
    b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: FT.dead(c.name) });
    any = true;
  }
  return any;
}
