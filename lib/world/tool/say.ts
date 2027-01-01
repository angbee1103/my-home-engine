/** 바꿀 것 한 줄의 글(W9-⑤) — 화면의 적용 창 · 주인에게 가는 줄 · 손댄 기록이 모두 이 함수 하나를 써요 */
import { TL } from "../textTool";
import type { ToolPut, ToolVal } from "./form";

const num = (v: ToolVal) => (typeof v === "number" ? v.toLocaleString("ko-KR") : String(v));
/** xn = 무엇의 이름(상태 · 스탯 · 아이템 · MPC · 상대 …) · vn = 값의 이름(시간대) */
export function sayPut(p: Pick<ToolPut, "k" | "was" | "to">, xn: string, vn: (v: ToolVal) => string = num): string {
  const S = TL.say;
  const move = (l: string) => S.move(l, vn(p.was), vn(p.to));
  const sw = (v: ToolVal) => (v ? S.on : S.off);
  switch (p.k) {
    case "bar":
    case "gauge":
    case "coin":
      return move(xn);
    case "stat":
      return move(S.stat(xn));
    case "trait":
      return move(S.trait(xn));
    case "ail":
      return S.ail(xn, p.to === true);
    case "mad":
      return S.mad(xn);
    case "mut":
      return p.to === 0 ? S.cure : move(S.grace);
    case "life":
      return S.life;
    case "item":
      return S.item(xn, Number(p.to));
    case "flag":
      return S.flag(xn, sw(p.was), sw(p.to));
    case "act":
      return p.to === 0 ? S.fill(xn) : move(S.act(xn));
    case "cnt":
      return p.to === 0 ? S.cnt(xn) : move(S.cnt2(xn));
    case "favor":
      return move(S.favor(xn));
    case "bond":
      return move(S.bond(xn));
    case "quest":
      return S.quest(xn, TL.qst[String(p.was)] ?? "", TL.qst[String(p.to)] ?? "");
    case "pet":
      return move(S.pet);
    case "petk":
      return p.to === "" ? S.petOff(xn) : S.petOn(xn);
    case "day":
      return move(S.day);
    case "tz":
      return move(S.tz);
  }
}
/** 한꺼번에 주기의 "무엇" */
export const sayMany = (m: { what: string; n: number }, xn: string): string => (m.what === "act" ? (xn ? TL.say.fill(xn) : TL.say.fills) : TL.say.item(xn, m.n));
