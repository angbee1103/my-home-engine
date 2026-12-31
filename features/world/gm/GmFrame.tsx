"use client";
/**
 * GM 화면의 틀(시안 11-1 ~ 11-10이 같이 쓰는 모양 · 확정 2026-12-29 — D11-W9-2 13장) — 그 **세계의 테마 모양 · 색 · 글꼴**로 화면을 꽉 채워요.
 * - 머리줄(뒤로 · 제목 · 세계 · 상태 · GM 메뉴) · 가운데(칸마다 따로 넘겨 봄) · 아래 저장 줄.
 * - 라이트 / 다크는 플레이 화면에서 고른 것(이 기기에 하나)을 그대로 따라가요. 배경 그림 · 화면 효과 · 칸 투명도는 플레이 화면에만(고치는 칸이 잘 읽혀야 해서).
 * - 폰은 플레이 화면처럼 보이는 만큼을 다 써요(홈의 아래 줄 대신 저장 줄).
 */
import { useMemo, useRef, type ReactNode } from "react";
import Link from "@/components/common/Link";
import { Icon } from "@/components/icons/Icon";
import { ROUTES } from "@/lib/routes";
import { useCursorAt } from "@/lib/shell/cursorRest";
import { setDevicePref, useDevicePref } from "@/lib/shell/device";
import { toneOf, type WorldDesign } from "@/lib/world/design";
import { STATUS_NAME, WT } from "@/lib/world/text";
import { ST } from "@/lib/world/textSet";
import type { WorldDetail } from "@/lib/world/types";
import "../fonts";
import { lookOf } from "../play/look";
import { usePhoneBox } from "../play/usePhoneBox";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { GmMenu, type GmAt } from "./GmMenu";
import { GmWhere } from "./GmWhere";
import gm from "./gm.module.css";
import look from "./gmLook.module.css";

type Props = { boardId: string; d: WorldDetail; here: GmAt; title: string; /** 고치는 중의 디자인(세계 설정) — 안 주면 저장된 것 */ design?: WorldDesign; testId: string; /** 넓은 화면에서는 안 쓰는 것 — 지금 보는 칸(폰) · 고치기 / 미리보기 */ view: string; side: Side; children: ReactNode; foot: ReactNode };
export type Side = "ed" | "pv";

export function GmFrame({ boardId, d, here, title, design = d.design, testId, view, side, children, foot }: Props) {
  const box = useRef<HTMLElement>(null);
  usePhoneBox(box);
  useCursorAt(d.design.cur.at === "home" ? "home" : "rest");
  const dark = useDevicePref("worldDark");
  const where = useMemo(() => ({ boardId, worldId: d.id }), [boardId, d.id]);
  const skin = useMemo(() => ({ ...toneOf(design, dark), bgTr: 0 }), [design, dark]);
  const tint = design.dark ? { dark, label: dark ? ST.tint.toLight : ST.tint.toDark, flip: () => setDevicePref("worldDark", !dark) } : null;
  return (
    <GmWhere value={where}>
    <main ref={box} className={[world.themed, gm.frame, look.gm, lookOf(skin.style)].filter(Boolean).join(" ")} style={themedStyle(skin)} data-style={skin.style} data-tone={dark && design.dark ? "dark" : "light"} data-testid={testId}>
      <header className={gm.head} data-k="head">
        <Link href={`${ROUTES.board(boardId)}?w=${encodeURIComponent(d.id)}&it=gm`} className={gm.ib} aria-label={WT.back}>
          <Icon name="arrowLeft" size={20} />
        </Link>
        <h1>{title}</h1>
        <span className={gm.chip} data-on="1">
          {d.name}
        </span>
        <span className={`${gm.chip} ${gm.wide}`}>{STATUS_NAME[d.status]}</span>
        <i className={gm.sp} data-k="sp" aria-hidden="true" />
        {tint ? (
          <button type="button" className={`${gm.ib} ${gm.wide}`} aria-label={tint.label} title={tint.label} onClick={tint.flip} data-testid="world-tint">
            <Icon name={dark ? "sun" : "moon"} size={20} />
          </button>
        ) : null}
        <GmMenu boardId={boardId} worldId={d.id} here={here} tint={tint} />
      </header>
      <div className={gm.body} data-view={view} data-side={side}>
        {children}
      </div>
      {foot}
    </main>
    </GmWhere>
  );
}

/** [고치기] [미리보기] — 미리보기 칸이 따로 안 들어가는 좁은 화면에서만 보여요 */
export function SideTabs({ side, set, labels = [WT.set.edit, WT.set.preview] }: { side: Side; set: (s: Side) => void; /** 두 버튼의 이름(장소 편집은 [수정] [지도]) */ labels?: readonly [string, string] }) {
  return (
    <div className={gm.sides} role="group" aria-label={labels[1]} data-k="tabs" data-testid="gm-sides">
      {(["ed", "pv"] as const).map((k) => (
        <button key={k} type="button" aria-pressed={k === side} onClick={() => set(k)} data-testid={`gm-side-${k}`}>
          {labels[k === "ed" ? 0 : 1]}
        </button>
      ))}
    </div>
  );
}
