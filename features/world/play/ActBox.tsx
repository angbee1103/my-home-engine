"use client";
/**
 * 상태 칸의 행동 횟수(W5-③-가 · 시안 World-Play 상태 칸 · D11-W5-3 4장) — 남은 수는 주인 · GM 쪽만 받아요(w_bag · P5).
 * 채우기는 GM 모드의 대화창 + 메뉴 › [행동 횟수 채우기]에서(확정 2026-12-20 · D11-W5-3 14장 — 이 칸의 버튼은 없앰).
 */
import { TT } from "@/lib/world/textTime";
import type { CharBag } from "@/lib/world/types";
import styles from "./play.module.css";

export function ActBox({ bag }: { bag: CharBag | null }) {
  // 셀 행동 횟수가 있는 세계인지는 가방 문의 답으로 봐요(무제한 · 꺼진 시스템은 빠져서 와요 — 플레이 화면의 규칙에는 이 칸이 없어요)
  if (!bag || !bag.acts.length) return null;
  return (
    <>
      <h3 data-k="sub">{TT.stHead}</h3>
      <ul className={styles.chips} data-k="chips" data-testid="acts">
        {bag.acts.map((a) => (
          <li key={a.k} data-out={a.left === 0 ? "1" : undefined}>
            {TT.stRow(a.k, a.left, a.max)}
          </li>
        ))}
      </ul>
    </>
  );
}
