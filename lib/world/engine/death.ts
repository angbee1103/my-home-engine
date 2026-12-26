/**
 * 사망(W8-① · D11 8-1 · 8-2 · 변이와 다른 상태의 끝은 W8-②-나 — body.ts) — 체력을 켠 세계에서 체력이 0이 되면 **그 자리에서** 사망이에요(전투 안팎 · 게이지 · 장소 효과 · 물건 모두 같은 규칙).
 * 든 방에 그대로 남아 읽기만 돼요. 물건 · 돈 · 유대 · 게이지 · 펫은 그대로고 "이번 전투" 효과와 걸린 상태이상만 끝나요(확정 2026-12-26 · D11-W8-1b 2장 ④).
 * 되살리는 길은 셋 — 전멸 규칙(battle.ts) · 부활 효과(아이템 · 스킬) · 부활 버튼(doors/revive.ts).
 */
import { BAR } from "../limits";
import { AT } from "../textAil";
import { FT } from "../textBattle";
import { takeAil } from "./ail";
import { bodyStep, dies, endOfBar } from "./body";
import type { Board } from "./run";
import { endOf } from "./sheet";
import type { Kit, Sheet } from "./types";

/** 살아 있는데 사망할 까닭이 있나(체력 0 · 끝이 "사망"인 상태 · 변이 유예가 끝남 — body.ts) */
export const falls = (s: Sheet, kit: Pick<Kit, "rules" | "live" | "now">): boolean => dies(s, kit);
/** 사망 — "이번 전투" 효과 · 상태이상 · 광기 증상 · 변이가 끝나요. 이미 닿은 수치(met)는 그대로(부활해도 처음 한 번뿐) */
export const die = (s: Sheet): Sheet => ({ ...endOf(s, "bat"), alive: false, ...(s.ails?.length ? { ails: [] } : {}), ...(s.mads?.length ? { mads: [] } : {}), ...(s.mut ? { mut: null } : {}), ...(s.chk ? { chk: s.bars } : {}) });
/** 다시 살아나요 — 체력은 hp로. 끝에 닿은 채 사망한 상태(끝이 사망 · 변이)는 시작값으로(안 그러면 끝에 붙은 채로 남아요 — W8-②-나) */
export function rise(s: Sheet, kit: Pick<Kit, "rules">, hp: number): Sheet {
  const bars = { ...s.bars, hp };
  for (const k of ["pol", "men"] as const) if (endOfBar(kit.rules, k) !== "none" && bars[k] === (k === "pol" ? BAR.max : BAR.min)) bars[k] = kit.rules.bars[k].start;
  return { ...s, alive: true, bars, ...(s.chk ? { chk: bars } : {}) };
}
/** 부활 — 세계 설정의 체력으로 · 게이지는 이제부터 다시 세요(사망한 동안은 멈춰 있었어요). 부활을 끈 세계 · 살아 있는 캐릭터면 null */
export function revive(s: Sheet, kit: Pick<Kit, "rules">): Sheet | null {
  if (s.alive || !kit.rules.revive || kit.rules.revive === "off") return null;
  return rise(s, kit, Math.max(1, kit.rules.reviveV ?? 1));
}

/**
 * 한 명의 몸 상태를 봐요(W8-① · W8-②-나) — 닿은 수치의 문구 · 광기 증상 · 변이를 하고, 쓰러졌으면 그 자리에서 사망으로.
 * lines = 방에 낼 줄(전투는 라운드 결과에 · 그 밖은 reap이 방에) · 사망의 줄은 deadLines가 따로(전투는 카드 뒤에 적어요)
 */
export function fallOne(b: Board, kit: Kit, id: string): { died: boolean; lines: string[] } {
  const c = b.chars.find((x) => x.id === id);
  const s = b.sheets.get(id);
  if (!c?.alive || !s?.alive) return { died: false, lines: [] };
  const got = bodyStep(s, kit);
  if (got.s !== s) b.sheets.set(id, got.s);
  if (got.lines.length || got.died) b.out.turned.add(id);
  if (!got.died) return { died: false, lines: got.lines };
  b.sheets.set(id, die(got.s));
  c.alive = false;
  b.out.died.push(id);
  return { died: true, lines: got.lines };
}
/** 상태이상으로 깎인 줄이 먼저(왜 그렇게 됐는지 — W8-①-나) */
function ailFirst(b: Board, kit: Pick<Kit, "id">, id: string, name: string): void {
  const said = takeAil(b.sheets.get(id)!);
  if (!said.text) return;
  b.sheets.set(id, said.s);
  b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: AT.line(name, said.text) });
}
/** 사망한 사람의 줄을 방에 — 아직 안 적은 사람만(그사이 부활했으면 안 적어요) */
export function deadLines(b: Board, kit: Pick<Kit, "id">): void {
  for (const id of b.out.died) {
    const c = b.chars.find((x) => x.id === id);
    if (!c || c.alive || b.out.told.has(id)) continue;
    b.out.told.add(id);
    ailFirst(b, kit, id, c.name);
    b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text: FT.dead(c.name) });
  }
}
/** 판의 캐릭터 모두의 몸 상태를 봐요 — 방에 한 줄씩. 사망 · 변이 · 증상 · 문구가 하나라도 있었으면 true */
export function reap(b: Board, kit: Kit): boolean {
  let any = false;
  for (const c of b.chars) {
    const s = b.sheets.get(c.id);
    // 이 요청에서 부활한 사람은 바로 산 사람으로(W8-①-나)
    if (s?.alive && !c.alive && c.owner !== null) wakeOne(b, c.id);
    const got = fallOne(b, kit, c.id);
    if (got.lines.length) ailFirst(b, kit, c.id, c.name);
    for (const text of got.lines) b.out.lines.push({ id: kit.id(), room: b.room, kind: "sys", scope: "room", to: [], by: null, name: "", text });
    any = got.died || got.lines.length > 0 || any;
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
