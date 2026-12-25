/**
 * 사망(W8-① · D11 8-1 · 8-2) — 체력을 켠 세계에서 체력이 0이 되면 **그 자리에서** 사망이에요(전투 안팎 · 게이지 · 장소 효과 · 물건 모두 같은 규칙).
 * 든 방에 그대로 남아 읽기만 돼요. 물건 · 돈 · 유대 · 게이지 · 펫은 그대로고 "이번 전투" 효과와 걸린 상태이상만 끝나요(확정 2026-12-26 · D11-W8-1b 2장 ④).
 * 되살리는 길은 셋 — 전멸 규칙(battle.ts) · 부활 효과(아이템 · 스킬) · 부활 버튼(doors/revive.ts).
 */
import { AT } from "../textAil";
import { FT } from "../textBattle";
import { takeAil } from "./ail";
import type { Board } from "./run";
import { endOf } from "./sheet";
import type { Kit, Sheet } from "./types";

/** 살아 있는데 체력이 0인가 */
export const falls = (s: Sheet, kit: Pick<Kit, "rules">): boolean => s.alive && kit.rules.bars.hp.on && s.bars.hp <= 0;
export const die = (s: Sheet): Sheet => ({ ...endOf(s, "bat"), alive: false, ...(s.ails?.length ? { ails: [] } : {}) });
/** 부활 — 세계 설정의 체력으로 · 게이지는 이제부터 다시 세요(사망한 동안은 멈춰 있었어요). 부활을 끈 세계 · 살아 있는 캐릭터면 null */
export function revive(s: Sheet, kit: Pick<Kit, "rules">): Sheet | null {
  if (s.alive || !kit.rules.revive || kit.rules.revive === "off") return null;
  return { ...s, alive: true, bars: { ...s.bars, hp: Math.max(1, kit.rules.reviveV ?? 1) } };
}

/** 한 명이 쓰러졌나 보고, 그 자리에서 사망으로 — 방의 줄은 deadLines가 따로(전투는 카드 뒤에 적어요) */
export function fallOne(b: Board, kit: Pick<Kit, "rules">, id: string): boolean {
  const c = b.chars.find((x) => x.id === id);
  const s = b.sheets.get(id);
  if (!c?.alive || !s || !falls(s, kit)) return false;
  b.sheets.set(id, die(s));
  c.alive = false;
  b.out.turned.add(id);
  b.out.died.push(id);
  return true;
}
/** 사망한 사람의 줄을 방에 — 아직 안 적은 사람만(그사이 부활했으면 안 적어요) */
export function deadLines(b: Board, kit: Pick<Kit, "id">): void {
  for (const id of b.out.died) {
    const c = b.chars.find((x) => x.id === id);
    if (!c || c.alive || b.out.told.has(id)) continue;
    b.out.told.add(id);
    // 상태이상으로 깎인 줄이 먼저(왜 쓰러졌는지 — W8-①-나)
    const said = takeAil(b.sheets.get(id)!);
    if (said.text) {
      b.sheets.set(id, said.s);
      b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: AT.line(c.name, said.text) });
    }
    b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: FT.dead(c.name) });
  }
}
/** 판에서 체력이 0이 된 캐릭터를 모두 — 방에 한 줄씩. 사망한 사람이 있었으면 true */
export function reap(b: Board, kit: Kit): boolean {
  let any = false;
  for (const c of b.chars) {
    const s = b.sheets.get(c.id);
    // 이 요청에서 부활한 사람은 바로 산 사람으로(W8-①-나)
    if (s?.alive && !c.alive && c.owner !== null) wakeOne(b, c.id);
    any = fallOne(b, kit, c.id) || any;
  }
  deadLines(b, kit);
  return any;
}
/** 부활했어요 — 판의 사람도 산 사람으로 */
export function wakeOne(b: Board, id: string): void {
  const c = b.chars.find((x) => x.id === id);
  if (c) c.alive = true;
  b.out.died = b.out.died.filter((x) => x !== id);
  b.out.told.delete(id);
}
