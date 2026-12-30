"use client";
/**
 * 세계 설정 › 디자인 › 커서(W9-③ · 확정 2026-12-30 · 28 문서 8-11) — 기본 커서 / 이 세계 커서 / 홈 커서 그대로.
 * 이 세계 커서의 칸은 홈의 커서 설정과 같은 부품(CursorPanel — "어디서 나올까"만 빼요). 테마 색을 따르는 모양 · 효과는 홈 테마가 아니라 이 세계의 색으로 나와요.
 */
import { useRef } from "react";
import { CursorFx } from "@/components/effects/CursorFx";
import { CursorPanel } from "@/features/admin/effects/CursorPanel";
import { CURSOR_0, type CursorCfg } from "@/lib/effects/config";
import { useDevicePref } from "@/lib/shell/device";
import { useNarrow } from "@/lib/shell/useNarrow";
import { CURSOR_AT, colorsOf, toneOf, type WorldDesign } from "@/lib/world/design";
import { ST } from "@/lib/world/textSet";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { designOf } from "./fields";
import { Segs } from "./parts";
import css from "./skin.module.css";
import type { WorldDraft } from "./useWorldDraft";

const T = ST.cur;
/** 이 세계 커서를 처음 고르면 모양이 켜진 채로(고르자마자 달라진 것이 보이게) */
const OWN_0: CursorCfg = { ...CURSOR_0, shape_on: true, scope: "all" };

export function CurSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  const dark = useDevicePref("worldDark");
  const narrow = useNarrow();
  // 다른 것을 골랐다 돌아와도 방금 고치던 것으로(저장하기 전까지)
  const kept = useRef<CursorCfg>(f.cur.cfg ?? OWN_0);
  const own = (cfg: CursorCfg) => {
    kept.current = cfg;
    put({ cur: { at: "own", cfg } });
  };
  return (
    <>
      <h3>{T.head}</h3>
      <Segs label={T.head} items={CURSOR_AT.map((k) => [k, T.at[k]] as const)} value={f.cur.at} onPick={(at) => (at === "own" ? own(kept.current) : put({ cur: { at, cfg: null } }))} testId="set-cur" />
      <p className={world.small}>{T.say[f.cur.at]}</p>
      {f.cur.at === "own" && f.cur.cfg ? (
        <div className={css.fx} data-testid="set-cur-own">
          <CursorPanel value={f.cur.cfg} set={(p) => own({ ...f.cur.cfg!, ...p })} colors={colorsOf(toneOf(designOf(f), dark))} mobile={narrow} noScope />
          <p className={world.small}>{T.off}</p>
        </div>
      ) : null}
    </>
  );
}

/** 미리보기 판 — 그 안에서만 이 세계 커서가 나와요. 다크 컬러칩이 있으면 둘 다 */
export function CursorPreview({ design }: { design: WorldDesign }) {
  return (
    <>
      <Pad design={toneOf(design, false)} name={design.dark ? ST.tone.light : null} />
      {design.dark ? <Pad design={toneOf(design, true)} name={ST.tone.dark} /> : null}
    </>
  );
}
function Pad({ design, name }: { design: WorldDesign; name: string | null }) {
  const area = useRef<HTMLDivElement>(null);
  return (
    <div ref={area} className={`${css.play} ${css.pad} ${world.themed}`} style={themedStyle(design)} data-fx-own="" data-own={design.cur.cfg?.shape_on ? "1" : undefined} data-testid="cursor-pad">
      <p className={css.head}>{name ? `${T.at[design.cur.at]} · ${name}` : T.at[design.cur.at]}</p>
      <div className={css.pane}>
        <b>{ST.back.sampleRoom}</b>
        <button type="button">{T.try}</button>
      </div>
      <CursorFx cfg={design.cur.cfg} colors={colorsOf(design)} area={area} />
    </div>
  );
}
