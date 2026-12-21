"use client";

/**
 * 홈 아이콘 꾸미기(시안 8-27 (가) 폴더 아래 [아이콘 꾸미기] · 8-28 [홈 아이콘 꾸미기] · D4 5-3).
 *
 * - 서랍을 연 동안(PC) · 모바일 위젯 탭의 [홈 아이콘 꾸미기]로 켜요. 켜면 폴더를 눌러도 게시판으로 안 가고 이 창이 떠요.
 * - 고르는 것 둘: 폴더 (기본) / 그림(정사각 · 투명 PNG · GIF). 게시판 이름은 늘 아래에 그대로.
 * - 그림은 꾸밈 그림이라 공개 통에 놓여요(홈을 보는 누구나 — CLAUDE.md 4장). 게시판 자체를 못 보는 사람에게는 폴더가 아예 안 나가요.
 * - 바꾸는 사람: 주인 · "테마 · 꾸미기"나 "게시판"을 맡은 공동 작성자(문이 한 번 더 걸러요).
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useUploader } from "@/components/common/media/useUploader";
import { board_icon } from "@/lib/data";
import type { BoardIcon, BoardItem } from "@/lib/data/types";
import { useRefreshDoors } from "@/lib/data/useDoor";
import { UPLOAD_ERROR_TEXT } from "@/lib/text/media";
import { DRAWER, ICON } from "@/lib/text/widgets";
import { useDrawer } from "../drawer/DrawerProvider";
import styles from "./icons.module.css";

/** 폴더 자리의 그림 — 그림 아이콘이면 그 그림, 아니면(또는 못 읽으면) 기본 폴더 */
export function FolderPicture({ icon, fallback }: { icon: BoardIcon | null | undefined; fallback: React.ReactNode }) {
  const img = useImageUrl(icon?.type === "image" ? { file: icon.file } : null);
  if (icon?.type !== "image" || img.status !== "ok") return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={styles.pic} src={img.image.url} alt="" width={40} height={40} draggable={false} />;
}

/** 폴더 아래 [아이콘 꾸미기] / [꾸미기 끝] + 도움말 */
export function IconBar() {
  const d = useDrawer();
  if (!d.manage || (!d.editing && !d.iconMode)) return null;
  return (
    <div className={styles.bar} data-testid="icon-bar">
      {d.iconMode ? (
        <>
          <Button tone="solid" className={styles.btn} onClick={() => d.setIconMode(false)}>
            {ICON.end}
          </Button>
          <p className={styles.hint}>{ICON.hint}</p>
        </>
      ) : (
        <Button className={styles.btn} onClick={() => d.setIconMode(true)}>
          {ICON.start}
        </Button>
      )}
    </div>
  );
}

export function IconDialog({ board, onClose }: { board: BoardItem | null; onClose: () => void }) {
  const toast = useToast();
  const refresh = useRefreshDoors();
  const input = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState(false);
  const icon = board?.icon ?? null;

  const set = async (next: BoardIcon) => {
    if (!board) return;
    setBusy(true);
    const r = await board_icon(board.id, next);
    setBusy(false);
    if (!r.ok) {
      toast.show(DRAWER.saveFailed);
      return;
    }
    await refresh();
    toast.show(ICON.saved(board.name));
  };

  const up = useUploader((item) => {
    const ref = item.result?.ref;
    if (ref && "file" in ref) void set({ type: "image", file: ref.file });
  });
  const last = up.items[up.items.length - 1];
  const upErr = last?.status === "error" && last.error ? UPLOAD_ERROR_TEXT[last.error] : null;

  return (
    <Dialog
      open={!!board}
      onClose={onClose}
      title={board ? ICON.dialog(board.name) : ""}
      testId="icon-dialog"
      footer={
        <Button tone="solid" onClick={onClose}>
          {ICON.close}
        </Button>
      }
    >
      {board && (
        <>
          <div className={styles.pick} role="radiogroup" aria-label={ICON.dialog(board.name)}>
            <button type="button" role="radio" aria-checked={icon?.type !== "image"} className={styles.opt} disabled={busy} onClick={() => void set({ type: "folder" })}>
              <svg viewBox="0 0 34 28" width="40" height="34" aria-hidden="true">
                <path d="M1.5 4.5h11l3 3h17v18h-31z" fill="var(--c-sf)" stroke="var(--c-tx)" strokeWidth="1.5" />
                <path d="M1.5 9.5h31" stroke="var(--c-tx)" strokeWidth="1.5" />
              </svg>
              {ICON.folder}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={icon?.type === "image"}
              className={styles.opt}
              disabled={busy}
              onClick={() => (icon?.type === "image" ? undefined : input.current?.click())}
            >
              <FolderPicture icon={icon} fallback={<span className={styles.empty} aria-hidden="true" />} />
              {ICON.image}
            </button>
          </div>
          <p className={styles.note}>{ICON.picNote}</p>
          <input
            ref={input}
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            hidden
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []).slice(0, 1);
              e.target.value = "";
              if (files.length) up.add(files);
            }}
          />
          <Button onClick={() => input.current?.click()} aria-busy={up.busy || busy || undefined}>
            {up.busy ? ICON.uploading : ICON.upload}
          </Button>
          {upErr && (
            <p className={styles.err} role="alert">
              {upErr}
            </p>
          )}
        </>
      )}
    </Dialog>
  );
}
