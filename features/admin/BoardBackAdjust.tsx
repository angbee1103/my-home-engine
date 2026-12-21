"use client";

/**
 * 게시판 뒷배경 사진 맞추기 창(B5 고침 2026-12-10 "게시판 꾸미기 할 때 뒷배경에 보이는 사진 어떻게 보이는지 조절하는 게 없어").
 *
 * - 홈 바탕 사진 맞추기(features/admin/home/WallAdjust.tsx)와 같은 모양 · 같은 셈이에요:
 *   어느 화면(PC · 폰) → 맞춤(화면 채우기 / 사진 전체 보이기) → 화면 채우기면 맞추는 칸(CropStage — 끌기 · 휠 · 두 손가락 · 막대 · 화살표).
 * - 옆(폰은 아래)에 그 화면 비율의 미리보기(사진 + 덮개)를 바로 보여 줘요.
 * - [적용]은 꾸미기 창의 고친 값(초안)에만 넣어요 — 꾸미기 창의 [저장]을 눌러야 게시판에 걸려요. [취소] · 바깥 · Esc는 버려요.
 */

import { useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { CropStage } from "@/components/common/media/CropStage";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { wallPhotoStyle } from "@/components/shell/home/Wallpaper";
import { WALL_FITS, type WallFit } from "@/lib/config/keys";
import { WALL_ADJ } from "@/lib/config/limits";
import type { BoardLook } from "@/lib/data/boardLook";
import { cropOf, WALL_ADJ_0, type WallAdj, type WallDevice } from "@/lib/shell/wallLook";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN } from "@/lib/text/admin";
import { BOARD_LOOK as T } from "@/lib/text/boardLook";
import { Row, Segs } from "./home/parts";
import { usePcScreen, wallRatio } from "./home/ScreenPreview";
import pv from "./home/preview.module.css";
import styles from "./boardLook.module.css";

const W = ADMIN.wall;
const DEVICES: WallDevice[] = ["pc", "mob"];
type Back = BoardLook["back"];

export function BoardBackAdjustDialog({ open, back, onApply, onClose }: { open: boolean; back: Back; onApply: (adj: { pc: WallAdj; mob: WallAdj }) => void; onClose: () => void }) {
  return (
    <Dialog open={open && !!back.img} onClose={onClose} title={T.adjTitle} wide testId="board-back-adj">
      {open && back.img ? <AdjustBody back={back} onApply={onApply} onClose={onClose} /> : null}
    </Dialog>
  );
}

function AdjustBody({ back, onApply, onClose }: { back: Back; onApply: (adj: { pc: WallAdj; mob: WallAdj }) => void; onClose: () => void }) {
  const toast = useToast();
  const pc = usePcScreen();
  const u = useImageUrl(back.img);
  const narrow = useNarrow();
  const [pick, setDevice] = useState<WallDevice | null>(null);
  const device: WallDevice = pick ?? (narrow ? "mob" : "pc");
  const [adjs, setAdjs] = useState<{ pc: WallAdj; mob: WallAdj }>({ pc: back.pc, mob: back.mob });
  const adj = adjs[device];
  const other: WallDevice = device === "pc" ? "mob" : "pc";
  const ratio = wallRatio(device, pc);
  const put = (patch: Partial<WallAdj>) => setAdjs((a) => ({ ...a, [device]: { ...a[device], ...patch } }));

  return (
    <div className={pv.adj}>
      <Row label={W.deviceLab}>
        <Segs label={W.deviceLab} items={DEVICES.map((d) => [d, W.devices[d]] as [WallDevice, string])} value={device} onPick={setDevice} testId="board-back-adj-device" />
      </Row>
      <Row label={W.fitLab} hint={W.fitTxt[adj.fit]}>
        <Segs label={W.fitLab} items={WALL_FITS.map((f) => [f, W.fits[f]] as [WallFit, string])} value={adj.fit} onPick={(fit) => put({ fit })} testId="board-back-adj-fit" />
      </Row>
      <div className={pv.adjGrid}>
        <div>
          {adj.fit === "cover" ? (
            u.status === "ok" ? (
              <CropStage key={device} image={u.image} ratio={ratio} crop={cropOf(adj)} onChange={(c) => put({ zoom: c.zoom, x: c.x, y: c.y })} zoom={WALL_ADJ.zoom} />
            ) : (
              <p>{u.status === "loading" ? "" : T.adjFailed}</p>
            )
          ) : null}
          <div className={pv.adjBtns} style={{ marginTop: 10 }}>
            <Button onClick={() => put({ ...WALL_ADJ_0, fit: adj.fit })} data-testid="board-back-adj-center">
              {W.adjCenter}
            </Button>
            <Button
              onClick={() => {
                setAdjs((a) => ({ ...a, [other]: { ...a[device] } }));
                toast.show(W.adjCopied(W.devices[other]));
              }}
              data-testid="board-back-adj-copy"
            >
              {W.adjCopy(W.devices[other])}
            </Button>
          </div>
        </div>
        <div>
          <p style={{ margin: "10px 0 6px", fontSize: 13 }}>
            <b>{T.adjPreview}</b> · {W.devices[device]}
          </p>
          <div className={pv.adjPv}>
            <div
              className={styles.adjPv}
              data-device={device}
              style={{ aspectRatio: `${ratio}`, "--dim": `${back.dim}%` } as CSSProperties}
              data-testid="board-back-adj-preview"
              aria-hidden
            >
              {u.status === "ok" ? <span className={styles.adjPvPhoto} style={wallPhotoStyle(u.image, adj, ratio)} /> : null}
              <span className={styles.adjPvDim} />
            </div>
          </div>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 12, opacity: 0.8 }}>{T.adjNote}</p>
      <div className={pv.adjBtns} style={{ justifyContent: "flex-end" }}>
        <Button onClick={onClose}>{T.cancel}</Button>
        <Button
          tone="solid"
          onClick={() => {
            onApply(adjs);
            toast.show(T.adjDone);
            onClose();
          }}
          data-testid="board-back-adj-ok"
        >
          {T.adjApply}
        </Button>
      </div>
    </div>
  );
}
