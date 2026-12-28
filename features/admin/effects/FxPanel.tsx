"use client";

/**
 * 화면 효과 설정 패널(시안 8-25 · 8-26 오른쪽 패널) — 탭 셋: 효과 · 설정 · 쓰는 곳.
 * 입자 하나 + 필터 하나(FX_STACK). 고르면 미리보기 판 · 홈에 바로, 저장은 0.4초 뒤 한 번(useEffectDraft).
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { FX_FILTERS } from "@/lib/config/keys";
import { FX_RANGE, type ScreenFxCfg } from "@/lib/effects/config";
import { EFFECTS as T } from "@/lib/text/effects";
import { FX_FILTER_LABEL, FX_PARTICLE_LABEL } from "@/lib/text/editor";
import { VIDEO_ACCEPT } from "@/components/common/media/video";
import { Grad } from "./CursorPanel";
import { ColorRow, Group, ImageSlot, onOff, Range, Segs, Thumb } from "./parts";
import { uploadImageOrVideo } from "./uploadAny";
import styles from "./effects.module.css";

export type FxWhereKey = "home" | "post" | "card" | "pair";
type Props = { value: ScreenFxCfg; set: (p: Partial<ScreenFxCfg>) => void; onNow: () => void; where: FxWhereKey; onWhere: (w: FxWhereKey) => void };

const FALL = ["snowdot", "snowflake", "snowreal", "rain", "rainslant", "heart", "heartdot", "heartline", "star5", "star6", "star4", "petal", "ginkgo", "maple", "bubble", "rise", "meteor", "paw", "mine"] as const;
const STAY = ["night", "firefly"] as const;

export function FxPanel({ value: c, set, onNow, where, onWhere }: Props) {
  const [tab, setTab] = useState<"e" | "s" | "u">("e");
  return (
    <>
      <div className={styles.ptabs}>
        {(["e", "s", "u"] as const).map((k) => (
          <button key={k} type="button" aria-pressed={tab === k} className={styles.ptab} onClick={() => setTab(k)}>
            {T.fTabs[k]}
          </button>
        ))}
      </div>
      <div className={styles.tabBody}>
        {tab === "e" && <EffectTab c={c} set={set} onNow={onNow} />}
        {tab === "s" && <SetTab c={c} set={set} />}
        {tab === "u" && (
          <>
            <p className={styles.hint}>{T.useLead}</p>
            <ul className={styles.use}>
              {T.useList.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <p className={styles.hint}>{T.usePostNote}</p>
            <Group label={T.where}>
              <Segs items={(["home", "post", "card", "pair"] as const).map((k) => [k, T.wheres[k]])} value={where} onPick={onWhere} testId="fx-where" />
            </Group>
          </>
        )}
      </div>
    </>
  );
}

/** 효과 고르기 칸 — 세계 설정(W9-①)도 같이 써요 */
export function EffectTab({ c, set, onNow }: { c: ScreenFxCfg; set: Props["set"]; onNow: () => void }) {
  return (
    <>
      <p className={styles.lab}>{T.stack}</p>
      <Group label={T.groupFall}>
        <Segs items={FALL.map((k) => [k, FX_PARTICLE_LABEL[k]])} value={c.p} onPick={(v) => set({ p: v })} testId="fx-particles" />
      </Group>
      <Group label={T.groupStay}>
        <Segs items={STAY.map((k) => [k, FX_PARTICLE_LABEL[k]])} value={c.p} onPick={(v) => set({ p: v })} />
      </Group>
      <Group label={T.groupOvl}>
        <Segs items={[["overlay", FX_PARTICLE_LABEL.overlay]]} value={c.p} onPick={(v) => set({ p: v as ScreenFxCfg["p"] })} />
      </Group>
      <Group label={T.groupOff}>
        <Segs items={[["none", T.noParticle]]} value={c.p} onPick={() => set({ p: "none" })} testId="fx-no-particle" />
      </Group>
      {(c.p === "rain" || c.p === "rainslant") && (
        <Group label={T.ripple}>
          <Segs items={onOff(T.on, T.off)} value={c.ripple} onPick={(v) => set({ ripple: v })} />
        </Group>
      )}
      {c.p === "mine" && <ImageSlot label={T.fxMine} value={c.mine} onPick={(v) => set({ mine: v })} empty={T.fxMineNone} />}
      {c.p === "overlay" && <OverlaySlot value={c.ovl} onPick={(v) => set({ ovl: v })} />}
      <Group label={T.filter}>
        <Segs items={FX_FILTERS.map((k) => [k, FX_FILTER_LABEL[k]])} value={c.f} onPick={(v) => set({ f: v })} testId="fx-filters" />
      </Group>
      {c.f === "crt" && (
        <>
          <Group label={T.crtColor}>
            <Segs items={(["green", "amber", "blue", "theme"] as const).map((k) => [k, T.crtColors[k]])} value={c.crt} onPick={(v) => set({ crt: v })} />
          </Group>
          <Group label={T.crtMode}>
            <Segs items={(["always", "flash"] as const).map((k) => [k, T.crtModes[k]])} value={c.crt_mode} onPick={(v) => set({ crt_mode: v })} testId="fx-crt-mode" />
          </Group>
          {c.crt_mode === "flash" && (
            <>
              <Range label={T.crtLen} aria={T.crtLenAria} value={c.crt_len} min={FX_RANGE.crt_len.min} max={FX_RANGE.crt_len.max} onChange={(v) => set({ crt_len: v })} show={T.sec(c.crt_len / 10)} />
              <Range label={T.every} aria={T.everyAria} value={c.crt_gap} min={FX_RANGE.crt_gap.min} max={FX_RANGE.crt_gap.max} onChange={(v) => set({ crt_gap: v })} show={T.secInt(c.crt_gap)} />
              <p className={styles.hint}>{T.crtHint}</p>
              <div className={styles.segs}>
                <Button onClick={onNow}>{T.now}</Button>
              </div>
            </>
          )}
        </>
      )}
      {c.f === "sig" && (
        <>
          <Range label={T.sigAmt} value={c.sig_amt} min={FX_RANGE.sig_amt.min} max={FX_RANGE.sig_amt.max} onChange={(v) => set({ sig_amt: v })} />
          <Range label={T.sigLen} aria={T.sigLenAria} value={c.sig_len} min={FX_RANGE.sig_len.min} max={FX_RANGE.sig_len.max} onChange={(v) => set({ sig_len: v })} show={T.sec(c.sig_len / 10)} />
          <Range label={T.every} aria={T.everyAria} value={c.sig_gap} min={FX_RANGE.sig_gap.min} max={FX_RANGE.sig_gap.max} onChange={(v) => set({ sig_gap: v })} show={T.secInt(c.sig_gap)} />
          <div className={styles.segs}>
            <Button onClick={onNow}>{T.now}</Button>
          </div>
        </>
      )}
      {c.f === "track" && (
        <>
          <Range label={T.tbN} value={c.tb_n} min={FX_RANGE.tb_n.min} max={FX_RANGE.tb_n.max} onChange={(v) => set({ tb_n: v })} />
          <Segs items={onOff(T.tbMouse.on, T.tbMouse.off)} value={c.tb_mouse} onPick={(v) => set({ tb_mouse: v })} />
          <Group label={T.tbColor}>
            <Segs items={(["white", "black", "theme", "custom"] as const).map((k) => [k, T.tbColors[k]])} value={c.tb_col} onPick={(v) => set({ tb_col: v })} />
          </Group>
          {c.tb_col === "custom" && <ColorRow label={T.tbC} aria={T.tbCAria} value={c.tb_c} onChange={(v) => set({ tb_c: v })} />}
        </>
      )}
    </>
  );
}

/** 진짜 눈 — 사진 또는 영상(mp4 · webm) 한 칸 */
function OverlaySlot({ value, onPick }: { value: { file: string } | null; onPick: (v: { file: string } | null) => void }) {
  const input = useRef<HTMLInputElement | null>(null);
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className={styles.slot}>
      <p className={styles.hint}>{T.ovlHint}</p>
      <div className={styles.slotRow}>
        <Thumb img={value} label={T.picOf(FX_PARTICLE_LABEL.overlay)} />
        <div className={styles.slotBtns}>
          <Button tone={value ? undefined : "solid"} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? T.ovlUploading : value ? T.ovlSwap : T.ovlUp}
          </Button>
          {value && (
            <Button
              onClick={() => {
                const prev = value;
                onPick(null);
                toast.show({ text: T.picOutDone, onUndo: () => onPick(prev) });
              }}
            >
              {T.picOut}
            </Button>
          )}
        </div>
      </div>
      {!value && <p className={styles.hint}>{T.ovlNone}</p>}
      <input
        ref={input}
        type="file"
        hidden
        accept={`image/png,image/jpeg,image/gif,image/webp,${VIDEO_ACCEPT}`}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (!f) return;
          setBusy(true);
          const r = await uploadImageOrVideo(f);
          setBusy(false);
          if ("err" in r) toast.show(r.err);
          else {
            onPick(r);
            toast.show(T.picDone);
          }
        }}
      />
    </div>
  );
}

/** 색 · 양 · 자리 칸 — layers = "놓이는 자리"의 말(홈은 위젯 뒤 / 앞 · 세계는 칸 뒤 / 앞) */
export function SetTab({ c, set, layers = T.layers }: { c: ScreenFxCfg; set: Props["set"]; layers?: Record<string, string> }) {
  return (
    <>
      <Group label={T.color}>
        <Segs items={[["theme", T.colorModes.theme], ["grad", T.colorModes.grad]]} value={c.col} onPick={(v) => set({ col: v as ScreenFxCfg["col"] })} testId="fx-color" />
      </Group>
      {c.col === "grad" && <Grad c1={c.c1} c2={c.c2} onC1={(v) => set({ c1: v })} onC2={(v) => set({ c2: v })} />}
      <Range label={T.amount} value={c.amt} min={FX_RANGE.amt.min} max={FX_RANGE.amt.max} onChange={(v) => set({ amt: v })} />
      <Range label={T.size} value={c.size} min={FX_RANGE.size.min} max={FX_RANGE.size.max} onChange={(v) => set({ size: v })} />
      <Range label={T.speed} value={c.speed} min={FX_RANGE.speed.min} max={FX_RANGE.speed.max} onChange={(v) => set({ speed: v })} />
      <Range label={T.sway} aria={T.swayAria} value={c.sway} min={FX_RANGE.sway.min} max={FX_RANGE.sway.max} onChange={(v) => set({ sway: v })} />
      <Group label={T.fDir}>
        <Segs items={(["down", "up", "wl", "wr"] as const).map((k) => [k, T.fDirs[k]])} value={c.dir} onPick={(v) => set({ dir: v })} />
      </Group>
      <Group label={T.layer}>
        <Segs items={(["back", "front"] as const).map((k) => [k, layers[k]])} value={c.layer} onPick={(v) => set({ layer: v })} testId="fx-layer" />
      </Group>
      <Group label={T.mouse}>
        <Segs items={(["none", "avoid"] as const).map((k) => [k, T.mice[k]])} value={c.mouse} onPick={(v) => set({ mouse: v })} />
      </Group>
      <Group label={T.mobile} hint={T.mobileHint}>
        <Segs items={onOff(T.on, T.off)} value={c.mob} onPick={(v) => set({ mob: v })} testId="fx-mobile" />
      </Group>
    </>
  );
}
