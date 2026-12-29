"use client";
/**
 * 세계 설정 › 디자인 › 배경 · 효과(W9-① · 시안 11-1 "글꼴 · 배경" · 10-9 시안 막대 · 28 문서 8-5) — 배경 그림 · 덮는 정도 · 칸 투명도 · 화면 효과.
 * 화면 효과는 홈의 화면 효과와 같은 칸을 그대로 써요(입자 하나 + 필터 하나 · 확정 2026-12-29).
 */
import { useRef, useState } from "react";
import { ScreenFx } from "@/components/effects/ScreenFx";
import { EffectTab, SetTab } from "@/features/admin/effects/FxPanel";
import { colorsOf, toneOf, type WorldDesign } from "@/lib/world/design";
import { SCREEN_FX_0, fxActive, type ScreenFxCfg } from "@/lib/effects/config";
import { DEFAULT_CROP } from "@/lib/media/refs";
import { BACK_RATIO, backPic } from "@/lib/world/fit";
import { SKIN } from "@/lib/world/limits";
import { ST } from "@/lib/world/textSet";
import { Backdrop } from "../Backdrop";
import { themedStyle } from "../themed";
import world from "../world.module.css";
import { PicField, Segs, Step } from "./parts";
import set from "./set.module.css";
import css from "./skin.module.css";
import type { WorldDraft } from "./useWorldDraft";

const T = ST.back;

export function BackSub({ dr, onNow }: { dr: WorldDraft; /** 가끔 켜지는 필터를 지금 한 번 보기(미리보기에) */ onNow: () => void }) {
  const { now: f, set: put } = dr;
  const [tab, setTab] = useState<"e" | "s">("e");
  // 효과를 "없음"으로 하면 저장하는 값은 비어 있지만, 다시 고를 때 색 · 양은 방금 것 그대로
  const kept = useRef<ScreenFxCfg>(f.fx ?? SCREEN_FX_0);
  const cfg = f.fx ?? { ...SCREEN_FX_0, p: "none" as const, f: "none" as const };
  const setFx = (p: Partial<ScreenFxCfg>) => {
    const next: ScreenFxCfg = { ...(f.fx ?? { ...kept.current, p: "none", f: "none" }), ...p };
    kept.current = next;
    put({ fx: fxActive(next) ? next : null });
  };
  return (
    <>
      <PicField label={T.pic} hint={T.picHint} value={f.bg && { file: f.bg.file }} slots={[{ key: "pc", label: T.pc, ratio: BACK_RATIO.pc }, { key: "mob", label: T.mob, ratio: BACK_RATIO.mob }]} crops={{ pc: f.bg?.pc ?? DEFAULT_CROP, mob: f.bg?.mob ?? DEFAULT_CROP }} onPick={(img, c) => ("file" in img ? put({ bg: backPic(img.file, c) }) : undefined)} onDrop={() => put({ bg: null })} testId="set-bg" />
      {f.bg ? (
        <>
          <Step label={T.dim} value={f.bgDim} min={SKIN.dim.min} max={SKIN.dim.max} step={SKIN.dim.step} unit={T.pct} onChange={(bgDim) => put({ bgDim })} testId="set-bg-dim" />
          <p className={world.small}>{T.dimHint}</p>
        </>
      ) : null}
      <Step label={T.tr} value={f.bgTr} min={SKIN.tr.min} max={SKIN.tr.max} step={SKIN.tr.step} unit={T.pct} onChange={(bgTr) => put({ bgTr })} testId="set-bg-tr" />
      <p className={world.small}>{T.trHint}</p>
      <h3>{T.fx}</h3>
      <p className={world.small}>{T.fxHint}</p>
      {f.fx ? <Segs label={T.fx} items={(["e", "s"] as const).map((k) => [k, T.tabs[k]] as const)} value={tab} onPick={setTab} testId="set-fx-tabs" /> : null}
      <div className={css.fx} data-testid="set-fx">
        {tab === "e" || !f.fx ? <EffectTab c={cfg} set={setFx} onNow={onNow} /> : <SetTab c={cfg} set={setFx} layers={T.layers} />}
      </div>
    </>
  );
}

/** 플레이 화면 미리보기 — 고치는 중 값으로. 다크 컬러칩이 있으면 둘 다 */
export function SkinPreview({ design, nudge }: { design: WorldDesign; nudge: number }) {
  return (
    <>
      <PlaySample design={toneOf(design, false)} name={design.dark ? ST.tone.light : null} nudge={nudge} />
      {design.dark ? <PlaySample design={toneOf(design, true)} name={ST.tone.dark} nudge={nudge} /> : null}
    </>
  );
}

function PlaySample({ design, name, nudge }: { design: WorldDesign; name: string | null; nudge: number }) {
  const host = useRef<HTMLDivElement>(null);
  return (
    <div className={`${css.play} ${world.themed}`} style={themedStyle(design)} data-testid={name === ST.tone.dark ? "preview-dark" : "preview-light"}>
      <Backdrop img={design.bg} dim={design.bgDim} />
      <ScreenFx cfg={design.fx} colors={colorsOf(design)} where="preview" host={host} mobile={false} nudge={nudge} />
      <div className={css.cols} ref={host}>
        <p className={css.head}>{name ? `${T.sample} · ${name}` : T.sample}</p>
        <div className={css.pane}>
          <b>{T.sampleRoom}</b>
          <span>{T.sampleLine}</span>
          <em className={set.big}>D10</em>
        </div>
      </div>
    </div>
  );
}
