"use client";
/**
 * GM 화면끼리 오가는 메뉴(시안 11-1 "GM 공통 메뉴") — 지금 있는 화면만. 복제와 파일은 그 묶음이 한 줄씩 더해요.
 * 넓은 화면은 한 줄, 폰은 [GM 메뉴 ▼]를 펴요. 바뀐 것이 있으면 떠나기 전에 물어요(useLeaveAsk)
 */
import { useEffect, useRef, useState } from "react";
import Link from "@/components/common/Link";
import { ROUTES } from "@/lib/routes";
import { LT } from "@/lib/world/textList";
import gm from "./gm.module.css";

const GM_AT = ["set", "lists", "places", "blocks", "tool"] as const;
export type GmAt = (typeof GM_AT)[number];
type Props = { boardId: string; worldId: string; here: GmAt; tint: { label: string; flip: () => void } | null };

export function GmMenu({ boardId, worldId, here, tint }: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: Event) => {
      if (!(e.target instanceof Node && box.current?.contains(e.target))) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const to = { set: ROUTES.edit(boardId, worldId), lists: ROUTES.worldLists(boardId, worldId), places: ROUTES.worldPlaces(boardId, worldId), blocks: ROUTES.worldBlocks(boardId, worldId), tool: ROUTES.worldTool(boardId, worldId) };
  return (
    <div ref={box} className={gm.menu} data-open={open ? "1" : undefined}>
      <button type="button" className={gm.menuBtn} data-btn="plain" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="gm-menu-open">
        {LT.menu.label} {open ? "▲" : "▼"}
      </button>
      <nav className={gm.menuList} aria-label={LT.menu.label} data-k="tabs" data-testid="gm-menu">
        {GM_AT.map((k) => (
          <Link key={k} href={to[k]} aria-current={k === here ? "page" : undefined}>
            {LT.menu[k]}
          </Link>
        ))}
        {tint ? (
          <button type="button" className={gm.menuTint} onClick={() => (tint.flip(), setOpen(false))} data-testid="world-tint-menu">
            {tint.label}
          </button>
        ) : null}
      </nav>
    </div>
  );
}
