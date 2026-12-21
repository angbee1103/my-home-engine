"use client";

/**
 * 게시판 꾸미기 창(요청 2026-12-04) — **제어판 › 게시판 꾸미기에서만** 열어요(게시판 화면에는 단추가 없어요 — 고침 17:09).
 * 주인 · "게시판 설정"을 맡은 공동 작성자만(board.manage). F20의 제어판 게시판 탭도 이 창을 같이 써요.
 *
 * - 색: 홈 테마 색 따라가기(처음 값) / 이 게시판만 색 정하기(바탕 · 면 · 글씨 · 포인트 — 지금 테마 색에서 시작) · 대비가 낮으면 한 줄로 알림.
 * - 뒷배경: 홈 테마 따라가기(처음 값) / 단색 / 사진(파일 고르기만 · GIF 됨 · 위에 바탕색 덮개 0 ~ 80%).
 *   사진은 [사진 맞추기]로 PC · 폰 화면마다 맞춤 · 확대 · 위치를 정해요(BoardBackAdjust.tsx · B5 고침 2026-12-10).
 * - 창 안의 작은 미리보기(목록 한 쪽 모양)로 고른 색 · 뒷배경을 바로 봐요. [취소]하면 저장된 모습 그대로.
 */

import { useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { useTheme } from "@/components/shell/ThemeProvider";
import { BOARD_BACK_MODES } from "@/lib/config/keys";
import { BOARD_BACK_DIM } from "@/lib/config/limits";
import { board_look } from "@/lib/data";
import { BOARD_LOOK_0, readBoardLook, type BoardColors, type BoardLook } from "@/lib/data/boardLook";
import type { BoardItem } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { contrast, FALLBACK_COLORS, onAccent } from "@/lib/shell/theme";
import { WALL_ADJ_0 } from "@/lib/shell/wallLook";
import { BOARD_LOOK as T } from "@/lib/text/boardLook";
import { wallPhotoStyle } from "@/components/shell/home/Wallpaper";
import { BoardBackAdjustDialog } from "./BoardBackAdjust";
import styles from "./boardLook.module.css";

const HEX = /^#[0-9a-fA-F]{6}$/;
const KEYS = ["bg", "sf", "tx", "ac"] as const;

function ColorRow({ name, value, onChange }: { name: string; value: string; onChange: (v: string) => void }) {
  /** 치는 동안만 글자 그대로(다 친 색 코드만 바깥으로) */
  const [text, setText] = useState<string | null>(null);
  return (
    <div className={styles.cRow}>
      <span className={styles.cName}>{name}</span>
      <input type="color" className={styles.swatch} value={value} aria-label={T.pick(name)} onChange={(e) => onChange(e.target.value.toLowerCase())} />
      <input
        className={styles.hex}
        value={text ?? value}
        maxLength={7}
        aria-label={T.hex(name)}
        onFocus={() => setText(value)}
        onBlur={() => setText(null)}
        onChange={(e) => {
          setText(e.target.value);
          const v = e.target.value.trim();
          if (HEX.test(v)) onChange(v.toLowerCase());
        }}
      />
    </div>
  );
}

/** 작은 미리보기 — 그 게시판 목록 한 쪽 모양(바탕 · 뒷배경 · 면 · 글씨 · 포인트) */
function MiniPreview({ name, colors, back }: { name: string; colors: BoardColors; back: BoardLook["back"] }) {
  const img = useImageUrl(back.mode === "photo" ? back.img : null);
  const vars = { "--p-bg": colors.bg, "--p-sf": colors.sf, "--p-tx": colors.tx, "--p-ac": colors.ac, "--p-on": onAccent(colors.ac), "--dim": `${back.dim}%` } as CSSProperties;
  return (
    <div className={styles.pv} style={vars} data-testid="board-look-preview" aria-hidden>
      {back.mode === "color" && <span className={styles.pvLayer} style={{ background: back.color }} />}
      {back.mode === "photo" && img.status === "ok" && <span className={styles.pvLayer} style={wallPhotoStyle(img.image, back.pc, 0)} />}
      {back.mode === "photo" && <span className={`${styles.pvLayer} ${styles.pvDim}`} />}
      <div className={styles.pvInner}>
        <div className={styles.pvHead}>
          <b>{name}</b>
          <span className={styles.pvBtn}>{T.pvWrite}</span>
        </div>
        <div className={styles.pvList}>
          {T.pvRows.map((r) => (
            <div key={r}>
              <span>{r}</span>
              <small>{T.pvDate}</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** 열 때만 그려요(부르는 쪽이 `open && <BoardLookDialog …/>`) — 그래서 늘 저장된 값에서 시작해요 */
export function BoardLookDialog({ board, onClose }: { board: BoardItem; onClose: () => void }) {
  const open = true;
  const { current } = useTheme();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const saved = board.look ? readBoardLook(board.look) : BOARD_LOOK_0;
  const [draft, setDraft] = useState<BoardLook>(saved);
  const [picker, setPicker] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const photo = useImageUrl(draft.back.img);
  const themeColors: BoardColors = current?.colors ?? FALLBACK_COLORS;
  const colors = draft.colors ?? themeColors;


  const setBack = (p: Partial<BoardLook["back"]>) => setDraft((d) => ({ ...d, back: { ...d.back, ...p } }));
  const ratio = Math.min(contrast(colors.tx, colors.bg), contrast(colors.tx, colors.sf));
  const photoMissing = draft.back.mode === "photo" && !draft.back.img;

  const save = async () => {
    setBusy(true);
    const res = await guard(() => board_look(board.id, draft));
    setBusy(false);
    if (!res) return;
    if (!res.ok) {
      toast.show(T.failed);
      return;
    }
    await refresh();
    toast.show(T.saved);
    onClose();
  };

  return (
    <>
      <Dialog
        open={open && !picker && !adjOpen}
        onClose={onClose}
        title={T.titleOf(board.name)}
        wide
        testId="board-look"
        footer={
          <>
            <Button onClick={onClose}>{T.cancel}</Button>
            <Button tone="solid" onClick={() => void save()} disabled={busy || photoMissing}>
              {T.save}
            </Button>
          </>
        }
      >
        <p className={styles.lead}>{T.lead}</p>
        <MiniPreview name={board.name} colors={colors} back={draft.back} />

        <fieldset className={styles.fs}>
          <legend className={styles.lg}>{T.colors}</legend>
          <div className={styles.opts}>
            {(["theme", "own"] as const).map((m) => (
              <label key={m} className={styles.opt}>
                <input
                  type="radio"
                  name="board-colors"
                  checked={m === "theme" ? draft.colors === null : draft.colors !== null}
                  onChange={() => setDraft((d) => ({ ...d, colors: m === "theme" ? null : { ...themeColors } }))}
                />
                {T.colorModes[m]}
              </label>
            ))}
          </div>
          {draft.colors && (
            <div className={styles.cGrid}>
              {KEYS.map((k) => (
                <ColorRow key={k} name={T.colorNames[k]!} value={draft.colors![k]} onChange={(v) => setDraft((d) => ({ ...d, colors: { ...(d.colors ?? themeColors), [k]: v } }))} />
              ))}
            </div>
          )}
          {draft.colors && ratio < 4.5 && (
            <p className={styles.warn} role="status">
              {T.lowContrast(ratio.toFixed(1))}
            </p>
          )}
        </fieldset>

        <fieldset className={styles.fs}>
          <legend className={styles.lg}>{T.back}</legend>
          <div className={styles.opts}>
            {BOARD_BACK_MODES.map((m) => (
              <label key={m} className={styles.opt}>
                <input type="radio" name="board-back" checked={draft.back.mode === m} onChange={() => setBack({ mode: m })} />
                {T.backModes[m]}
              </label>
            ))}
          </div>
          {draft.back.mode === "color" && (
            <div className={styles.cGrid}>
              <ColorRow name={T.backColor} value={draft.back.color} onChange={(color) => setBack({ color })} />
            </div>
          )}
          {draft.back.mode === "photo" && (
            <div className={styles.photoBox}>
              <div className={styles.thumb} data-empty={!draft.back.img || undefined}>
                {photo.status === "ok" ? <span className={styles.thumbImg} style={{ backgroundImage: `url("${photo.image.url.replace(/"/g, "%22")}")` }} aria-hidden /> : <span>{T.photoNone}</span>}
              </div>
              <div className={styles.photoSide}>
                <Button onClick={() => setPicker(true)}>{draft.back.img ? T.photoChange : T.photoPick}</Button>
                {draft.back.img ? (
                  <Button onClick={() => setAdjOpen(true)} data-testid="board-back-adj-open">
                    {T.adjOpen}
                  </Button>
                ) : null}
                <label className={styles.dim}>
                  <span>{T.dim(draft.back.dim)}</span>
                  <input type="range" min={BOARD_BACK_DIM.min} max={BOARD_BACK_DIM.max} step={BOARD_BACK_DIM.step} value={draft.back.dim} onChange={(e) => setBack({ dim: Number(e.target.value) })} />
                </label>
                <p className={styles.note}>{T.dimNote}</p>
              </div>
              <p className={styles.note}>{T.photoNote}</p>
              <p className={styles.note}>{T.photoPublic}</p>
            </div>
          )}
        </fieldset>

        <Button onClick={() => setDraft((d) => ({ ...BOARD_LOOK_0, ...(d.fs !== undefined ? { fs: d.fs } : {}) }))}>{T.reset}</Button>
      </Dialog>
      <BoardBackAdjustDialog open={open && adjOpen} back={draft.back} onApply={(a) => setBack(a)} onClose={() => setAdjOpen(false)} />
      <ImagePicker
        open={open && picker}
        onClose={() => setPicker(false)}
        title={T.photoTitle}
        slots={[{ key: "back", label: T.photoSlot, ratio: null }]}
        album={false}
        reach="all"
        onPick={(v) => {
          setBack({ img: v.img, mode: "photo", pc: { ...WALL_ADJ_0 }, mob: { ...WALL_ADJ_0 } });
          setPicker(false);
        }}
      />
    </>
  );
}
