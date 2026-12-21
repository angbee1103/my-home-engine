"use client";

/**
 * 제어판 › 바탕 · 효과 › 바탕화면 카드 아래: 화면 미리보기(PC · 폰 · 사진 넘기기) + 아이콘 크기(F20 ② 고침).
 *
 * - 미리보기는 실제 화면 비율 그대로(ScreenPreview) — 2026-12-07 "지금 미리보기는 비율이 다른 것 같아서".
 * - 아이콘 크기는 테마마다 하나(모든 아이콘 한꺼번에 — 2026-12-07). − · + 단추 · 막대 · [처음 크기로].
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { ICON_SIZE } from "@/lib/config/limits";
import type { WallDevice } from "@/lib/shell/wallLook";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN } from "@/lib/text/admin";
import type { ThemeEdit } from "../draft";
import { Row, Segs } from "./parts";
import { ScreenPreview } from "./ScreenPreview";
import styles from "./home.module.css";
import pv from "./preview.module.css";

const T = ADMIN.wall;
const DEVICES: WallDevice[] = ["pc", "mob"];

export function WallScreen({ th, set }: { th: ThemeEdit; set: (p: Partial<ThemeEdit>) => void }) {
  // 폰에서 열면 폰 화면부터
  const narrow = useNarrow();
  const [pick, setDevice] = useState<WallDevice | null>(null);
  const device: WallDevice = pick ?? (narrow ? "mob" : "pc");
  const [at, setAt] = useState(0);
  const photos = th.wallKind === "photo" ? th.wallPhotos.length : 0;
  const i = photos ? Math.min(at, photos - 1) : 0;
  const size = th.iconSize;
  const step = (by: number) => set({ iconSize: Math.min(ICON_SIZE.max, Math.max(ICON_SIZE.min, size + by)) });

  return (
    <>
      <div className={pv.head}>
        <b style={{ fontSize: 13 }}>{T.pvTitle}</b>
        <Segs label={T.pvLab} items={DEVICES.map((d) => [d, T.devices[d]] as [WallDevice, string])} value={device} onPick={setDevice} testId="admin-wall-pv-device" />
        {photos > 1 ? (
          <span className={pv.step}>
            <button type="button" className={pv.ib} aria-label={T.pvPrev} disabled={i === 0} onClick={() => setAt(i - 1)}>
              ‹
            </button>
            <span data-testid="admin-wall-pv-at">{T.pvPhoto(i + 1, photos)}</span>
            <button type="button" className={pv.ib} aria-label={T.pvNext} disabled={i >= photos - 1} onClick={() => setAt(i + 1)}>
              ›
            </button>
          </span>
        ) : null}
      </div>
      <div className={pv.pvWrap}>
        <ScreenPreview
          colors={th.colors}
          wall={{ kind: th.wallKind, photos: th.wallPhotos, look: th.wallLook }}
          device={device}
          index={i}
          iconSize={size}
          testId="admin-wall-preview"
        />
      </div>
      {photos > 1 ? (
        // 사진마다 작은 화면 미리보기 — 누르면 위 큰 미리보기가 그 사진으로(2026-12-07 "첫 사진만 크게 보고 나머지는 못 봐서")
        <div className={pv.strip} role="group" aria-label={T.pvPick} data-testid="admin-wall-pv-strip">
          {th.wallPhotos.map((_, n) => (
            <button
              key={n}
              type="button"
              className={pv.stripBtn}
              data-device={device}
              aria-label={T.pvPhotoOf(n + 1)}
              aria-pressed={n === i}
              onClick={() => setAt(n)}
            >
              <ScreenPreview colors={th.colors} wall={{ kind: th.wallKind, photos: th.wallPhotos, look: th.wallLook }} device={device} index={n} iconSize={size} />
              <span>{n + 1}</span>
            </button>
          ))}
        </div>
      ) : null}
      <p className={styles.hint}>{T.pvHint}</p>
      <Row label={T.iconLab} hint={T.iconHint}>
        <div className={pv.size} data-testid="admin-icon-size">
          <button type="button" className={pv.ib} aria-label={T.iconDn} disabled={size <= ICON_SIZE.min} onClick={() => step(-ICON_SIZE.step)}>
            −
          </button>
          <input
            type="range"
            min={ICON_SIZE.min}
            max={ICON_SIZE.max}
            step={ICON_SIZE.step}
            value={size}
            aria-label={T.iconLab}
            aria-valuetext={T.iconVal(size)}
            onChange={(e) => set({ iconSize: Number(e.target.value) })}
          />
          <button type="button" className={pv.ib} aria-label={T.iconUp} disabled={size >= ICON_SIZE.max} onClick={() => step(ICON_SIZE.step)}>
            +
          </button>
          <span className={pv.val} data-testid="admin-icon-size-val">
            {T.iconVal(size)}
          </span>
          <Button className={styles.btnSm} disabled={size === ICON_SIZE.default} onClick={() => set({ iconSize: ICON_SIZE.default })}>
            {T.iconReset}
          </Button>
        </div>
      </Row>
    </>
  );
}
