"use client";

/**
 * 바탕 사진 맞추기 창(F20 ② 고침 · 2026-12-07 "어떻게 보일지 조정하는 게 없어").
 *
 * - 어느 화면(PC · 폰) → 맞춤(화면 채우기 / 사진 전체 보이기) → 화면 채우기면 그림 넣기 창과 같은 맞추는 칸(CropStage —
 *   끌기 · 휠 · 두 손가락 · 막대 · 화살표). 밝은 네모가 그 화면이에요.
 * - 옆(폰은 아래)에 화면 미리보기(ScreenPreview — 메뉴줄 · 폴더까지)로 바로 보여 줘요.
 * - [적용]은 고친 값(초안)에만 넣어요 — [저장]을 눌러야 홈에 걸려요. [취소] · 바깥 · Esc는 버려요.
 */

import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { CropStage } from "@/components/common/media/CropStage";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { WALL_FITS, type WallFit } from "@/lib/config/keys";
import { WALL_ADJ } from "@/lib/config/limits";
import type { ImageRef } from "@/lib/media/refs";
import { adjOf, cropOf, setAdj, WALL_ADJ_0, type WallDevice, type WallLookItem } from "@/lib/shell/wallLook";
import { useNarrow } from "@/lib/shell/useNarrow";
import { ADMIN } from "@/lib/text/admin";
import type { ThemeEdit } from "../draft";
import { Row, Segs } from "./parts";
import { ScreenPreview, usePcScreen, wallRatio } from "./ScreenPreview";
import pv from "./preview.module.css";

const T = ADMIN.wall;
const DEVICES: WallDevice[] = ["pc", "mob"];

export function WallAdjustDialog({ th, index, onApply, onClose }: { th: ThemeEdit; index: number | null; onApply: (look: WallLookItem[]) => void; onClose: () => void }) {
  const open = index !== null && !!th.wallPhotos[index];
  return (
    <Dialog open={open} onClose={onClose} title={T.adjTitle((index ?? 0) + 1)} wide testId="admin-wall-adj">
      {open ? <AdjustBody key={index} th={th} index={index} img={th.wallPhotos[index]!} onApply={onApply} onClose={onClose} /> : null}
    </Dialog>
  );
}

function AdjustBody({ th, index, img, onApply, onClose }: { th: ThemeEdit; index: number; img: ImageRef; onApply: (look: WallLookItem[]) => void; onClose: () => void }) {
  const toast = useToast();
  const pc = usePcScreen();
  const u = useImageUrl(img);
  // 폰에서 열면 폰 화면부터
  const narrow = useNarrow();
  const [pick, setDevice] = useState<WallDevice | null>(null);
  const device: WallDevice = pick ?? (narrow ? "mob" : "pc");
  const [look, setLook] = useState<WallLookItem[]>(th.wallLook);
  const adj = adjOf(look, img, device);
  const other: WallDevice = device === "pc" ? "mob" : "pc";
  const put = (patch: Partial<typeof adj>) => setLook((l) => setAdj(l, img, device, { ...adjOf(l, img, device), ...patch }));

  return (
    <div className={pv.adj}>
      <Row label={T.deviceLab}>
        <Segs label={T.deviceLab} items={DEVICES.map((d) => [d, T.devices[d]] as [WallDevice, string])} value={device} onPick={setDevice} testId="admin-wall-adj-device" />
      </Row>
      <Row label={T.fitLab} hint={T.fitTxt[adj.fit]}>
        <Segs label={T.fitLab} items={WALL_FITS.map((f) => [f, T.fits[f]] as [WallFit, string])} value={adj.fit} onPick={(fit) => put({ fit })} testId="admin-wall-adj-fit" />
      </Row>
      <div className={pv.adjGrid}>
        <div>
          {adj.fit === "cover" ? (
            u.status === "ok" ? (
              <CropStage
                key={device}
                image={u.image}
                ratio={wallRatio(device, pc)}
                crop={cropOf(adj)}
                onChange={(c) => put({ zoom: c.zoom, x: c.x, y: c.y })}
                zoom={WALL_ADJ.zoom}
              />
            ) : (
              <p>{u.status === "loading" ? "" : T.adjFailed}</p>
            )
          ) : null}
          <div className={pv.adjBtns} style={{ marginTop: 10 }}>
            <Button onClick={() => put({ ...WALL_ADJ_0, fit: adj.fit })} data-testid="admin-wall-adj-center">
              {T.adjCenter}
            </Button>
            <Button
              onClick={() => {
                setLook((l) => setAdj(l, img, other, adjOf(l, img, device)));
                toast.show(T.adjCopied(T.devices[other]));
              }}
              data-testid="admin-wall-adj-copy"
            >
              {T.adjCopy(T.devices[other])}
            </Button>
          </div>
        </div>
        <div>
          <p style={{ margin: "10px 0 6px", fontSize: 13 }}>
            <b>{T.pvTitle}</b> · {T.devices[device]}
          </p>
          <div className={pv.adjPv}>
            <ScreenPreview colors={th.colors} wall={{ kind: "photo", photos: th.wallPhotos, look }} device={device} index={index} iconSize={th.iconSize} testId="admin-wall-adj-preview" />
          </div>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: 12, opacity: 0.8 }}>{T.adjNote}</p>
      <div className={pv.adjBtns} style={{ justifyContent: "flex-end" }}>
        <Button onClick={onClose}>{T.adjCancel}</Button>
        <Button
          tone="solid"
          onClick={() => {
            onApply(look);
            toast.show(T.adjDone);
            onClose();
          }}
          data-testid="admin-wall-adj-ok"
        >
          {T.adjApply}
        </Button>
      </div>
    </div>
  );
}
