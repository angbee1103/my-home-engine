"use client";

/**
 * 크게 보기의 옆 칸(시안 3-1 오른쪽 260px · 3-2 사진 아래).
 *
 * 보기: 태그(누르면 그 태그만 보기) · 설명 · "날짜 · 공개 범위" · 아래 버튼 넷 · "앨범형은 댓글 없이 사진만 보여줘요".
 * 맨 위 [크게 채워 보기] / [한 화면에 맞추기](2026-12-15) — 폭이 남는(세로로 긴) 사진에만 · 보는 사람 누구나.
 * 버튼은 할 수 있는 사람에게만(D2 4-2 · can()):
 * - [태그·설명 고치기] · [미리보기 영역 다시 고르기] = 쓴 사람
 * - [원본 내려받기] = 이 사진을 읽을 수 있는 사람(문 file_original이 권한을 보고 준 주소로만)
 * - [삭제] = 쓴 사람 · 주인 · 공동 작성자(주인의 사진은 빼고) → "사진 1장을 삭제해요." → 목록으로 + 알림 + [되돌리기]
 * 고치기: 그 자리에서 태그 켜고 끄기 · 설명 · 공개 범위 · [취소] [저장](R2-52 ②). 새 태그는 올리기 화면에서만(D4 4-2).
 */

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { VisibilityField } from "@/components/common/VisibilityField";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { ALBUM_DESC_MAX } from "@/lib/config/limits";
import { album_update, file_original, post_trash, trash_restore, type BoardItem, type PostDetail } from "@/lib/data";
import { readAlbum } from "@/lib/data/album";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { useCan, useRefreshDoors } from "@/lib/data/useDoor";
import type { Visibility } from "@/lib/config/keys";
import { VIEW_EDIT, VIEWER } from "@/lib/text/album";
import { listDate } from "@/lib/text/date";
import { visLabel } from "@/lib/text/labels";
import { VIS_FIELD } from "@/lib/text/list";
import { albumListHref, takeOpenedFromList } from "../nav";
import { RecropDialog } from "./RecropDialog";
import styles from "./viewer.module.css";

type Props = {
  board: BoardItem;
  photo: PostDetail;
  boardTags: string[];
  editing: boolean;
  onEditing: (on: boolean) => void;
  /** 크게 채워 보는 중인가 · null이면 채울 폭이 없는 사진(버튼 없음) */
  fill: boolean | null;
  onFill: (on: boolean) => void;
  onShowTag: (tag: string) => void;
  onLeave: () => void;
};

export function PhotoSide({ board, photo: p, boardTags, editing, onEditing, fill, onFill, onShowTag, onLeave }: Props) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [recrop, setRecrop] = useState(false);
  const a = readAlbum(p.data);
  const t = postTargetOf(p, board);
  const canEdit = isOk(ask("post.edit", t));
  const canTrash = isOk(ask("post.trash", t));

  async function download() {
    if (!a.img) return;
    const res = await file_original(a.img).catch(() => null);
    if (!res?.ok) {
      toast.show(VIEWER.cannot);
      return;
    }
    const link = document.createElement("a");
    link.href = res.data.url;
    link.download = res.data.name;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function askTrash(anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      lines: [VIEWER.delLine],
      count: 1,
      unit: "장",
      run: () => post_trash([p.id]),
      restore: () => trash_restore([p.id]),
      leave: () => {
        onLeave();
        takeOpenedFromList();
        router.replace(albumListHref(board.id));
      },
      after: refresh,
    });
  }

  if (editing) return <EditPanel board={board} photo={p} boardTags={boardTags} onDone={() => onEditing(false)} />;

  return (
    <aside className={styles.side} data-testid="viewer-side">
      {p.tags.length > 0 && (
        <div>
          <span className={styles.head}>{VIEWER.tagsHead}</span>
          <div className={styles.tags}>
            {p.tags.map((tag) => (
              <button key={tag} type="button" className={styles.tag} onClick={() => onShowTag(tag)}>
                #{tag}
              </button>
            ))}
          </div>
        </div>
      )}
      <div>
        <span className={styles.head}>{VIEWER.descHead}</span>
        <p className={styles.desc} data-testid="viewer-desc">
          {a.desc || <span className={styles.soft}>{VIEWER.noDesc}</span>}
        </p>
      </div>
      <span className={styles.meta}>
        {listDate(p.created_at)} · {visLabel(p.vis, board.view)}
      </span>
      <div className={styles.actions}>
        {fill !== null && (
          <button type="button" className={styles.act} onClick={() => onFill(!fill)} data-testid="viewer-fill">
            <Icon name={fill ? "zoomOut" : "zoomIn"} size={16} />
            {fill ? VIEWER.fit : VIEWER.fill}
          </button>
        )}
        {canEdit && (
          <button type="button" className={styles.act} onClick={() => onEditing(true)}>
            <Icon name="pencil" size={16} />
            {VIEWER.edit}
          </button>
        )}
        {canEdit && a.img && (
          <button type="button" className={styles.act} onClick={() => setRecrop(true)}>
            <Icon name="image" size={16} />
            {VIEWER.recrop}
          </button>
        )}
        {a.img && (
          <button type="button" className={styles.act} onClick={() => void download()} data-testid="viewer-download">
            <Icon name="download" size={16} />
            {VIEWER.original}
          </button>
        )}
        {canTrash && (
          <button type="button" className={styles.act} onClick={(e) => askTrash(e.currentTarget)}>
            <Icon name="trash" size={16} />
            {VIEWER.del}
          </button>
        )}
      </div>
      <p className={[styles.soft, styles.wideOnly].join(" ")}>{VIEWER.noComments}</p>
      <p className={[styles.soft, styles.narrowOnly].join(" ")}>{VIEWER.hintMobile}</p>
      {canEdit && a.img && <RecropDialog open={recrop} photo={p} onClose={() => setRecrop(false)} />}
    </aside>
  );
}

/** 그 자리에서 고치기 — 태그 켜고 끄기 · 설명 · 공개 범위(비밀번호 · 비공개 안내) · [취소] [저장] */
function EditPanel({ board, photo: p, boardTags, onDone }: { board: BoardItem; photo: PostDetail; boardTags: string[]; onDone: () => void }) {
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const a = readAlbum(p.data);
  const [tags, setTags] = useState<string[]>(p.tags);
  const [desc, setDesc] = useState(a.desc);
  const [vis, setVis] = useState<Visibility>(p.vis);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<{ desc?: string; pw?: string; other?: string }>({});
  const [busy, setBusy] = useState(false);
  const all = [...new Set([...boardTags, ...p.tags])];

  async function save() {
    if (busy) return;
    if ([...desc].length > ALBUM_DESC_MAX) return setErr({ desc: VIEW_EDIT.descTooLong });
    setBusy(true);
    const res = await guard(() => album_update(p.id, { tags, desc, vis, password: pw }));
    if (!res || !res.ok) setBusy(false);
    if (!res) return;
    if (!res.ok) {
      if (res.error === "invalid" && res.fields?.includes("password")) return setErr({ pw: VIS_FIELD.pwShort });
      if (res.error === "invalid" && res.fields?.includes("desc")) return setErr({ desc: VIEW_EDIT.descTooLong });
      return setErr({ other: res.error === "notfound" ? VIEWER.cannot : VIEW_EDIT.failed });
    }
    // 새 자료를 받은 뒤에 닫아요 — 닫히자마자 바뀐 태그 · 설명이 보이게.
    // 〈고쳤어요〉 알림은 띄우지 않아요(바뀐 글이 바로 보여서 · 2026-12-02 "안 예쁨 · 없애도 될 듯")
    await refresh();
    setBusy(false);
    onDone();
  }

  return (
    <aside className={[styles.side, styles.editSide].join(" ")} data-testid="viewer-edit">
      <div>
        <span className={styles.head}>{VIEW_EDIT.tagsHead}</span>
        {all.length ? (
          <div className={styles.tags} role="group" aria-label={VIEW_EDIT.tagsHead}>
            {all.map((tag) => (
              <button key={tag} type="button" className={styles.tag} aria-pressed={tags.includes(tag)} onClick={() => setTags((s) => (s.includes(tag) ? s.filter((x) => x !== tag) : [...s, tag]))}>
                #{tag}
              </button>
            ))}
          </div>
        ) : (
          <p className={styles.soft}>{VIEW_EDIT.noTags}</p>
        )}
      </div>
      <label className={styles.field}>
        <span className={styles.head}>{VIEW_EDIT.desc}</span>
        <input className={styles.input} value={desc} maxLength={ALBUM_DESC_MAX} onChange={(e) => setDesc(e.target.value)} aria-invalid={!!err.desc} />
        {err.desc && <span className={styles.err}>{err.desc}</span>}
      </label>
      <div className={styles.visBox}>
        <VisibilityField kind="album" board={boardTargetOf(board)} value={vis} onChange={setVis} password={pw} onPassword={setPw} mode="edit" savedVis={p.vis} look="radio" pwError={err.pw} />
      </div>
      {err.other && (
        <p className={styles.err} role="alert">
          {err.other}
        </p>
      )}
      <div className={styles.editBtns}>
        <Button onClick={onDone}>{VIEW_EDIT.cancel}</Button>
        <Button tone="solid" onClick={() => void save()} disabled={busy}>
          {VIEW_EDIT.save}
        </Button>
      </div>
    </aside>
  );
}
