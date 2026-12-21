"use client";
/** 세계 설정 › 기본(11-1) — 소개(이름 · 한 줄 · 소개 글 · 그림 · 밝기) / 입장 · 상태(주의사항 · 진행 상태 · 만든 사람 · 복제) */
import { INTRO_RATIO, INTRO_SHAPES, PIC_RATIO, introFit0, picFit0, readIntroFit, readPicFit } from "@/lib/world/fit";
import { BRIGHT_NAME, SHAPE_NAME, WT } from "@/lib/world/text";
import { WORLD_BRIGHT } from "@/lib/world/keys";
import { WORLD_LIMITS as L } from "@/lib/world/limits";
import type { WorldDetail } from "@/lib/world/types";
import { Toggle } from "@/features/admin/home/parts";
import { CountField } from "../Field";
import { StatusRow } from "../StatusRow";
import styles from "../world.module.css";
import { PicField, Segs } from "./parts";
import type { WorldDraft } from "./useWorldDraft";

const S = WT.set;

export function IntroSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set, errors } = dr;
  return (
    <>
      <CountField label={S.field.name} value={f.name} max={L.name} placeholder={S.namePh} err={errors.name} onChange={(name) => set({ name })} testId="set-name" />
      <CountField label={S.oneLab} value={f.one} max={L.one} placeholder={S.onePh} err={errors.one} onChange={(one) => set({ one })} testId="set-one" />
      <CountField label={S.field.intro} value={f.intro} max={L.intro} rows={7} placeholder={S.introPh} err={errors.intro} onChange={(intro) => set({ intro })} testId="set-intro" />
      <PicField
        label={S.field.intro_pic}
        hint={S.introPicHint}
        value={f.intro_pic}
        slots={[{ key: "intro", label: S.field.intro_pic, ratio: INTRO_RATIO[f.intro_fit.shape] }]}
        crops={{ intro: f.intro_fit.crop }}
        onPick={(intro_pic, c) => set({ intro_pic, intro_fit: readIntroFit({ shape: f.intro_fit.shape, crop: c.intro }) })}
        onDrop={() => set({ intro_pic: null, intro_fit: introFit0() })}
        testId="set-intro-pic"
      />
      {f.intro_pic ? (
        <>
          <Segs label={S.shape} items={INTRO_SHAPES.map((x) => [x, SHAPE_NAME[x]] as const)} value={f.intro_fit.shape} onPick={(shape) => (shape === f.intro_fit.shape ? undefined : set({ intro_fit: introFit0(shape) }))} testId="set-intro-shape" />
          <p className={styles.small}>{S.shapeHint}</p>
        </>
      ) : null}
      <PicField
        label={S.field.pic}
        hint={f.pic ? S.picHint : S.picNone}
        value={f.pic}
        slots={[
          { key: "card", label: S.slotCard, ratio: PIC_RATIO },
          { key: "hero", label: S.slotHero, ratio: PIC_RATIO },
        ]}
        crops={f.pic_fit}
        onPick={(pic, c) => set({ pic, pic_fit: readPicFit(c) })}
        onDrop={() => set({ pic: null, pic_fit: picFit0() })}
        testId="set-pic"
      />
      <h3>{S.field.bright}</h3>
      <Segs label={S.field.bright} items={WORLD_BRIGHT.map((b) => [b, BRIGHT_NAME[b]] as const)} value={f.bright} onPick={(bright) => set({ bright })} off={() => !f.pic} />
      <p className={styles.small}>{S.brightHint}</p>
    </>
  );
}

export function EntrySub({ dr, d }: { dr: WorldDraft; d: WorldDetail }) {
  const { now: f, set, errors } = dr;
  return (
    <>
      <h3>{S.field.notice_on}</h3>
      <Toggle on={f.notice_on} label={S.noticeTgl} sub={S.noticeHint} onChange={(notice_on) => set({ notice_on })} testId="set-notice-on" />
      {f.notice_on ? <CountField label={S.field.notice} value={f.notice} max={L.notice} rows={4} placeholder={S.noticePh} err={errors.notice} onChange={(notice) => set({ notice })} testId="set-notice" /> : null}
      <h3>{WT.gmStatus}</h3>
      <StatusRow d={d} />
      <p className={styles.small}>
        {S.statusNote[d.status]} {S.statusNow}
      </p>
      <h3>{S.field.credit}</h3>
      {d.origin_credit ? <p className={styles.small}>{S.origin(d.origin_credit)}</p> : null}
      <CountField label={S.creditLab} value={f.credit} max={L.credit} placeholder={S.creditPh} err={errors.credit} onChange={(credit) => set({ credit })} testId="set-credit" />
      <Toggle on={f.allow_copy} label={S.field.allow_copy} sub={S.copyHint} onChange={(allow_copy) => set({ allow_copy })} testId="set-copy" />
      {d.gm_side?.no_export ? (
        <p className={styles.small}>{WT.noExportLine}</p>
      ) : (
        <Toggle on={f.allow_reexport} label={S.field.allow_reexport} sub={S.reHint} onChange={(allow_reexport) => set({ allow_reexport })} testId="set-re" />
      )}
    </>
  );
}
