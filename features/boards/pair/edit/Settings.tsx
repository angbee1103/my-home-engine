"use client";

/**
 * 페어 편집의 창들(시안 5-3 · 5-4 · D4 4-4) — 페어틀 편집(F12)과 바로 편집이 같이 써요.
 *
 * - 편집 설정(폰의 [⋯ 설정]): 페어틀 테마 바꾸기 · 글꼴 · 숨은 칸 (기본 편집) → 바로 편집 · 되돌리기 · 〈화면 효과〉 ·
 *   "쓴 글과 넣은 그림은 저절로 저장돼요." · [닫기]
 * - 페어틀 테마 바꾸기: 여섯 가운데 고르면 그 틀로(글과 그림은 그대로 — 틀에만 있는 칸도 안 지움).
 * - 되돌리기: 묻는 창(D4 3-1 다 — 기준은 마지막 [완료] 모습 · 고침 2026-12-03 · 되돌린 뒤에는 못 가져와요).
 * - 화면 효과(D4 3-12 · 시안에 없어서 더함): F4의 화면 효과 칸 · 그리는 것은 F19.
 */

import Link from "@/components/common/Link";
import type { ReactNode } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { FxField } from "@/components/common/FxField";
import { PAIR_FRAMES } from "@/lib/config/keys";
import type { PairFrame } from "@/lib/data/pair";
import type { PostFx } from "@/lib/fx";
import { EDIT, FRAME_NAME, SETTINGS } from "@/lib/text/pair";
import styles from "./edit.module.css";

export function EditSettingsDialog({ open, onClose, onTheme, onFont, hiddenHref, hiddenLabel, onRevert, onFx, extra, vis }: { open: boolean; onClose: () => void; onTheme: () => void; onFont: () => void; hiddenHref: string; hiddenLabel?: string; onRevert: () => void; onFx: () => void; extra?: { label: string; onClick: () => void } | null; vis?: ReactNode }) {
  return (
    <Dialog open={open} onClose={onClose} title={SETTINGS.title} testId="pair-settings" footer={<Button tone="solid" onClick={onClose}>{SETTINGS.close}</Button>}>
      {/* 공개 범위(2026-12-07 — 페어틀 편집에서도 바로) */}
      {vis}
      <div className={styles.menu}>
        <Button onClick={onTheme}>{SETTINGS.theme}</Button>
        <Button onClick={onFont}>{SETTINGS.font}</Button>
        {extra && <Button onClick={extra.onClick}>{extra.label}</Button>}
        <Link href={hiddenHref} className={styles.bb}>
          {hiddenLabel ?? SETTINGS.hidden}
        </Link>
        <Button onClick={onFx}>{SETTINGS.fx}</Button>
        <Button onClick={onRevert}>{SETTINGS.revert}</Button>
      </div>
      <p className={styles.hint}>{SETTINGS.hint}</p>
    </Dialog>
  );
}

export function FrameDialog({ open, onClose, value, onPick }: { open: boolean; onClose: () => void; value: PairFrame; onPick: (f: PairFrame) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={SETTINGS.themeTitle} testId="pair-frame" footer={<Button onClick={onClose}>{SETTINGS.cancel}</Button>}>
      <p className={styles.hint} style={{ marginTop: 0, marginBottom: 10 }}>
        {SETTINGS.themeHint}
      </p>
      <div className={styles.themeList}>
        {PAIR_FRAMES.map((f) => (
          <button key={f} type="button" className={styles.themeOpt} aria-current={f === value} onClick={() => onPick(f)}>
            {FRAME_NAME[f]}
          </button>
        ))}
      </div>
    </Dialog>
  );
}

export function RevertDialog({ open, onClose, onGo }: { open: boolean; onClose: () => void; onGo: () => void }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={SETTINGS.revertTitle}
      alert
      testId="pair-revert"
      footer={
        <>
          <Button onClick={onClose}>{SETTINGS.keep}</Button>
          <Button tone="solid" onClick={onGo}>
            {SETTINGS.go}
          </Button>
        </>
      }
    >
      <p className={styles.hint} style={{ marginTop: 0 }}>
        {SETTINGS.revertBody}
      </p>
    </Dialog>
  );
}

export function FxDialog({ open, onClose, value, onChange }: { open: boolean; onClose: () => void; value: PostFx; onChange: (v: PostFx) => void }) {
  return (
    <Dialog open={open} onClose={onClose} title={EDIT.fxTitle} testId="pair-fx" footer={<Button tone="solid" onClick={onClose}>{EDIT.close}</Button>}>
      <FxField value={value} onChange={onChange} />
    </Dialog>
  );
}
