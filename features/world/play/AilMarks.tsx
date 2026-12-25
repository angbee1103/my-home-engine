import type { BAil } from "@/lib/world/battleCard";
import { AT } from "@/lib/world/textAil";
import css from "./battle.module.css";

/** 이름 옆의 상태이상 표시(시안 "혈" · "골" — 두 글자까지 · 겹이면 수도). 멤버 목록과 전투 카드가 같이 써요. 표시 글자를 안 정한 것은 이름으로 */
export function AilMarks({ list }: { list: readonly BAil[] }) {
  if (!list.length) return null;
  return (
    <span className={css.marks} role="img" aria-label={`${AT.title}: ${AT.mark(list)}`} data-testid="ail-marks">
      {list.map((a, i) => (
        <i key={i} aria-hidden="true">
          {a.m || a.n}
          {a.lv > 1 ? a.lv : ""}
        </i>
      ))}
    </span>
  );
}
