"use client";

/**
 * 꾸밈 창 · 설정 탭 둘(F19 · 시안 8-17 오른쪽 패널).
 * - 창: 효과(없음 · 반짝 · 글리치 · 계속 글리치 · 흔들 · 깜빡 · 둥실 · 누르면 연달아 · 저절로 연달아) ·
 *   연달아 뜰 때 최대 몇 개까지(원래 창까지 센 수) · 창 모양(기본 · 옛날 윈도우 · 둥근 창) · 그림(오류창만 — 오류 · 경고 · 안내 · 물음).
 *   창 종류(오류창 · 다운로드 중 …)는 공통 [레이아웃·크기] 탭에서(= 레이아웃 칸 — 시안 "창 종류").
 * - 문구(공통 [글자] 탭은 글꼴이라 이름을 달리 — 시안 "글자 고치기"): 지금 종류의 글자 칸 전부(윗줄 제목 · 본문 · 버튼 …) — 비우면 처음 글자. 서랍을 연 동안 창 안에서 바로 고칠 수도 있어요.
 */

import { POPUP_CHROMES, POPUP_FX, POPUP_ICONS } from "@/lib/config/keys";
import { DECO_RANGE, POPUP_TX_MAX } from "@/lib/config/limits";
import { useTheme } from "@/components/shell/ThemeProvider";
import { POPUP_W, popupDefaults } from "@/lib/text/widgetF19";
import { POPUP_FIELDS, popupType, readPopup, type PopupCfg, type PopupTxKey } from "@/lib/widgets/f19Cfg";
import { layoutLabel } from "@/lib/widgets/kinds";
import type { WidgetBodyProps } from "../registry";
import { useCfg } from "../content/useCfg";
import { Hint, Range, Seg } from "../content/Fields";
import box from "../content/content.module.css";

const CM = DECO_RANGE.popup.cascadeMax;

export function PopupLook({ widget: w }: WidgetBodyProps) {
  const c = useCfg<PopupCfg>(w, readPopup);
  const cfg = c.cfg;
  const type = popupType(w.layout);
  const many = cfg.fx === "cascade" || cfg.fx === "auto";
  return (
    <div data-testid="popup-look">
      <Hint>{POPUP_W.hint}</Hint>
      <Hint>{POPUP_W.typeNote(layoutLabel("popup", type))}</Hint>
      <Seg label={POPUP_W.fx} value={cfg.fx} options={POPUP_FX.map((k) => [k, POPUP_W.fxs[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, fx: v }), true)} />
      {many && (
        <>
          <Range label={POPUP_W.max} value={cfg.max} min={CM.min} max={CM.max} unit="" onChange={(v) => c.set((x) => ({ ...x, max: v }))} />
          <Hint>{POPUP_W.maxNote}</Hint>
        </>
      )}
      <Hint>{POPUP_W.motionNote}</Hint>
      <Seg label={POPUP_W.chrome} value={cfg.chrome} options={POPUP_CHROMES.map((k) => [k, POPUP_W.chromes[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, chrome: v }), true)} />
      {cfg.chrome === "retro" && <Hint>{POPUP_W.colorNote}</Hint>}
      {type === "error" && <Seg label={POPUP_W.icon} value={cfg.icon} options={POPUP_ICONS.map((k) => [k, POPUP_W.icons[k]] as const)} onPick={(v) => c.set((x) => ({ ...x, icon: v }), true)} />}
    </div>
  );
}

export function PopupText({ widget: w }: WidgetBodyProps) {
  const t = useTheme();
  const c = useCfg<PopupCfg>(w, readPopup);
  const type = popupType(w.layout);
  const defs = popupDefaults(type, t.home?.name ?? "");
  const setTx = (k: PopupTxKey, v: string) => c.set((x) => ({ ...x, tx: { ...x.tx, [k]: v } }));
  return (
    <div data-testid="popup-text">
      <Hint>{POPUP_W.textHint}</Hint>
      <Hint>{POPUP_W.typeNote(layoutLabel("popup", type))}</Hint>
      {POPUP_FIELDS[type].map((k) => (
        <label key={k} className={box.label} style={{ marginBottom: 10 }}>
          <span>{POPUP_W.field[k]}</span>
          <input className={box.text} value={c.cfg.tx[k] ?? ""} placeholder={defs[k]} maxLength={POPUP_TX_MAX} onChange={(e) => setTx(k, e.target.value)} data-testid={`popup-tx-${k}`} />
        </label>
      ))}
    </div>
  );
}
