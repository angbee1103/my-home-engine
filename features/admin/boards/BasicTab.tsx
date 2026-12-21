"use client";

/**
 * 제어판 › 게시판 › 기본(시안 12-3 기본 카드 · 바깥 링크 카드).
 *
 * - 게시판: 이름(12자 · 같은 이름 금지) · 종류(못 바꿈 · 글 수 · [이 게시판 보기]) · 아이콘(폴더 / 그림 — 홈 아이콘 꾸미기와 같은 값 · R2-56) ·
 *   메뉴에 보이기 · 바탕화면 폴더 · 게시판 꾸미기(색 · 뒷배경 — F14 꾸미기 창 · 그 창에서 따로 저장) · [이 게시판 지우기](이름 쓰기 → 글째 휴지통).
 * - 바깥 링크: 이름 · 주소(https만) · 새 창으로 열기 · 메뉴에 보이기 · 바탕화면 아이콘 · [이 링크 지우기](확인 → 바로 · 되돌리기 없음).
 * - 고친 값은 [저장] 줄로(지우기 · 꾸미기 창은 바로).
 */

import Link from "@/components/common/Link";
import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BoardLookDialog } from "@/features/admin/BoardLookDialog";
import lookCss from "@/features/admin/boardLook.module.css";
import { useTheme } from "@/components/shell/ThemeProvider";
import { Card, Segs, TextRow, Toggle } from "@/features/admin/home/parts";
import { uploadImage } from "@/features/admin/home/upload";
import { FolderPicture } from "@/features/widgets/icons/IconDecorate";
import { isOk } from "@/lib/auth/can";
import { BOARD_LIMITS } from "@/lib/config/limits";
import { board_delete, link_delete } from "@/lib/data";
import { readBoardLook } from "@/lib/data/boardLook";
import { cleanLinkUrl, sameBoardName } from "@/lib/data/boards";
import type { AdminBoardItem } from "@/lib/data/types";
import { useCan } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { FALLBACK_COLORS } from "@/lib/shell/theme";
import { BOARD_LOOK } from "@/lib/text/boardLook";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";
import { WT } from "@/lib/world/text";
import { useBoardDraft } from "./boardDraft";
import home from "@/features/admin/home/home.module.css";
import styles from "./boards.module.css";

export function BasicTab({ board: b, onGone }: { board: AdminBoardItem; onGone: () => void }) {
  const d = useBoardDraft();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  const [look, setLook] = useState(false);
  const { current } = useTheme();
  const lookNow = readBoardLook(b.look);
  const lookColors = lookNow.colors ?? current?.colors ?? FALLBACK_COLORS;
  const [busy, setBusy] = useState(false);
  const isLink = b.t === "link";
  const name = b.name;
  const nameErr = !name.trim() ? T.nameEmpty : d.list.some((x) => x.id !== b.id && sameBoardName(x.name, name)) ? T.nameDup : null;
  const urlBad = isLink && !cleanLinkUrl(b.url ?? "");
  const icon = b.icon ?? { type: "folder" as const };
  const canDel = isLink ? true : isOk(ask("board.delete"));

  const pickIcon = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    const r = await uploadImage(f);
    setBusy(false);
    if (!r.ok) {
      toast.show(T.iconFail);
      return;
    }
    d.set(b.id, { icon: { type: "image", file: r.value.file } });
  };

  const remove = (anchor: HTMLElement) => {
    const nm = name.trim() || T.noName;
    if (isLink) {
      del.ask({
        kind: "hard",
        verb: "지우기",
        anchor,
        question: T.linkDelTitle(nm),
        irreversibleText: T.linkDelBody,
        confirmLabel: T.linkDelOk,
        doneText: T.linkDelDone,
        run: async () => {
          const r = await link_delete(b.id);
          if (r.ok) {
            d.drop(b.id);
            onGone();
            await d.reload();
          }
          return r;
        },
      });
      return;
    }
    del.ask({
      kind: "hard",
      verb: "지우기",
      question: T.delTitle(nm),
      irreversibleText: b.kind === "world" ? WT.admin.boardDelBody : T.delBody(b.count),
      typed: b.name.trim(),
      confirmLabel: T.delOk,
      doneText: T.delDone(nm),
      run: async () => {
        const r = await board_delete(b.id);
        if (r.ok) {
          d.drop(b.id);
          onGone();
          await d.reload();
        }
        return r;
      },
    });
  };

  return (
    <div className={styles.stack}>
      <Card title={isLink ? T.linkCard : T.basic} testId="board-basic">
        <TextRow label={isLink ? T.linkNameLab : T.nameLab} value={name} max={BOARD_LIMITS.name} err={nameErr} onChange={(v) => d.set(b.id, { name: v })} testId="board-name" />
        {isLink ? (
          <div className={home.row}>
            <label className={home.lab} htmlFor={`url-${b.id}`}>
              {T.urlLab}
            </label>
            <input
              id={`url-${b.id}`}
              className={home.inp}
              value={b.url ?? ""}
              inputMode="url"
              placeholder="https://"
              aria-invalid={urlBad || undefined}
              onChange={(e) => d.set(b.id, { url: [...e.target.value].slice(0, BOARD_LIMITS.url).join("") })}
              data-testid="link-url"
            />
            {urlBad ? <p className={home.err}>{T.urlErr}</p> : null}
          </div>
        ) : (
          <div className={home.row}>
            <p className={home.lab}>{T.kindLab}</p>
            <div className={home.lk}>
              <span className={styles.chip}>{T.kindLabel(b.kind)}</span>
              <span className={home.hint}>{b.kind === "world" ? WT.admin.boardKindNote : T.kindNote(b.count, b.kind === "album")}</span>
              <Link className={styles.lnk} href={ROUTES.board(b.id)}>
                {T.open}
              </Link>
            </div>
            {b.kind === "world" && !b.world_on ? <p className={home.hint}>{WT.admin.boardOffNote}</p> : null}
          </div>
        )}
        {isLink ? <Toggle on={b.new_tab} onChange={(v) => d.set(b.id, { new_tab: v })} label={T.newTab} sub={T.newTabHint} testId="link-newtab" /> : null}
        <Toggle on={b.in_menu} onChange={(v) => d.set(b.id, { in_menu: v })} label={T.menu} sub={isLink ? undefined : T.menuHint} testId="board-menu" />
        <Toggle on={b.on_desk} onChange={(v) => d.set(b.id, { on_desk: v })} label={isLink ? T.deskLink : T.desk} testId="board-desk" />
        {isLink ? (
          <p className={home.hint}>{T.linkIconNote}</p>
        ) : (
          <div className={home.row} style={{ marginTop: 10 }}>
            <p className={home.lab}>{T.iconLab}</p>
            <Segs
              label={T.iconLab}
              items={[
                ["folder", T.iconModes.folder],
                ["image", T.iconModes.image],
              ]}
              value={icon.type}
              onPick={(v) => (v === "folder" ? d.set(b.id, { icon: { type: "folder" } }) : file.current?.click())}
              testId="board-icon"
            />
            <div className={home.lk}>
              <span className={styles.icPrev} aria-hidden>
                <FolderPicture icon={icon} fallback={<i className={styles.fic} />} />
              </span>
              <Button onClick={() => file.current?.click()} disabled={busy}>
                {icon.type === "image" ? T.iconChange : T.iconUp}
              </Button>
              <input ref={file} type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => void pickIcon(e.target.files?.[0] ?? undefined)} />
            </div>
            <p className={home.hint}>{T.iconHint}</p>
          </div>
        )}
      </Card>
      {!isLink ? (
        <Card title={T.lookLab}>
          <p className={home.hint}>{T.lookHint}</p>
          <p className={styles.lookNow} data-testid="board-look-sum">
            <span className={lookCss.chips} aria-hidden>
              {[lookColors.bg, lookColors.sf, lookColors.tx, lookColors.ac].map((x, i) => (
                <i key={i} style={{ background: x }} />
              ))}
            </span>
            {BOARD_LOOK.sumColors(lookNow.colors !== null)} · {BOARD_LOOK.sumBack(lookNow.back.mode)}
          </p>
          <div className={home.lk}>
            <Button onClick={() => setLook(true)} data-testid="board-look-open">
              {T.lookBtn}
            </Button>
          </div>
        </Card>
      ) : null}
      {canDel ? (
        <div>
          <Button tone="danger" onClick={(e) => remove(e.currentTarget)} data-testid="board-delete">
            {isLink ? T.delLink : T.delBoard}
          </Button>
        </div>
      ) : null}
      {look ? <BoardLookDialog board={b} onClose={() => setLook(false)} /> : null}
    </div>
  );
}
