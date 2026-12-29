"use client";
/** GM 화면끼리 오가는 메뉴(시안 11-1 "GM 공통 메뉴") — 지금 있는 화면만. 장소 · 지도 · 블록 편집기 · GM 도구 · 복제와 파일은 그 묶음이 한 줄씩 더해요. 바뀐 것이 있으면 떠나기 전에 물어요(useLeaveAsk) */
import Link from "@/components/common/Link";
import { ROUTES } from "@/lib/routes";
import { LT } from "@/lib/world/textList";
import styles from "./world.module.css";

export function GmMenu({ boardId, worldId, here }: { boardId: string; worldId: string; here: "set" | "lists" }) {
  const to = { set: ROUTES.edit(boardId, worldId), lists: ROUTES.worldLists(boardId, worldId) };
  return (
    <nav className={styles.gmMenu} aria-label={LT.menu.label} data-testid="gm-menu">
      {(["set", "lists"] as const).map((k) => (
        <Link key={k} href={to[k]} aria-current={k === here ? "page" : undefined}>
          {LT.menu[k]}
        </Link>
      ))}
    </nav>
  );
}
