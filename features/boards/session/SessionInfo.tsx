"use client";

/**
 * 세션 정보창(시안 9-1 오른쪽에서 밀려 나옴 · 9-2 아래에서 올라옴 · D4 4-7) — 카드를 누르면 글이 아니라 이 창이 열려요.
 *
 * 카드 그림(원본 비율) · 시나리오 제목 · 룰 · 플레이 시간(날짜별 시간의 합) · 날짜별 시간 · 참여자 · 태그(누르면 그 태그만) ·
 * 링크(티알방 · 타래 · 백업 로그) · 메모.
 * 아래 줄: [스포일러 가림 켜기 / 끄기](누구나 — 이 화면에서만 · D4 4-7) · [편집](쓴 사람) · [삭제](쓴 사람 · 주인 · 공동 작성자 — D2 4-2).
 * 삭제는 F2의 "묻기 → 지우기 → 알림 + 되돌리기"(누른 [삭제] 아래 작은 창) → 목록으로 + 〈(제목) · 휴지통으로 옮겼어요 (30일 보관)〉 + [되돌리기].
 *
 * Esc · [닫기]로 닫혀요(폰은 바깥을 눌러도). 열리면 초점이 창 머리로 와요.
 */

import { useEffect, useRef } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Icon } from "@/components/icons/Icon";
import { post_trash, trash_restore, type BoardItem, type PostDetail } from "@/lib/data";
import { readSession } from "@/lib/data/trpg";
import { DEL, INFO, SPOIL, dK, hmK } from "@/lib/text/session";
import { SessionPic, fitBox } from "./SessionPic";
import styles from "./session.module.css";

type Props = {
  board: BoardItem;
  /** null = 받는 중 */
  post: PostDetail | null;
  no: string | null;
  hidden: boolean;
  onSpoil: (hide: boolean) => void;
  narrow: boolean;
  onClose: () => void;
  onEdit: () => void;
  onTag: (tag: string) => void;
  onDeleted: () => void;
  /** 지운 뒤 · 되돌린 뒤 목록 자료 새로 받기 */
  onChanged: () => void;
  links: React.ReactNode;
  canEdit: boolean;
  canTrash: boolean;
};

export function SessionInfo({ post, no, hidden, onSpoil, narrow, onClose, onEdit, onTag, onDeleted, onChanged, links, canEdit, canTrash }: Props) {
  const del = useDelete();
  const head = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // 열리면 초점을 창 머리로 · Esc로 닫기(다른 창(편집 · 지우기)이 열려 있으면 그 창이 먼저)
  const id = post?.id ?? null;
  useEffect(() => {
    head.current?.focus({ preventScroll: true });
  }, [id]);
  // 폰: 아래에서 올라온 창이 열려 있는 동안 확인용 "보는 사람" 막대를 숨겨요(창의 버튼을 가리지 않게)
  useEffect(() => {
    if (!narrow) return;
    document.documentElement.dataset.sheet = "1";
    return () => {
      delete document.documentElement.dataset.sheet;
    };
  }, [narrow]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector("dialog[open]")) return;
      onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const s = post ? readSession(post.data) : null;
  const min = s ? s.dates.reduce((a, x) => a + x.min, 0) : 0;
  const box = s ? fitBox(s.card.ar, narrow ? 340 : 396, narrow ? 240 : 360) : { w: 0, h: 0 };

  function askDelete(anchor: HTMLElement) {
    if (!post) return;
    del.ask({
      kind: "trash",
      verb: "삭제",
      anchor,
      lines: [DEL.line],
      count: 1,
      unit: "개",
      doneText: DEL.done(post.title),
      run: () => post_trash([post.id]),
      restore: () => trash_restore([post.id]),
      leave: onDeleted,
      after: onChanged,
    });
  }

  return (
    <>
      {narrow && <div className={styles.ipShade} onClick={onClose} aria-hidden="true" />}
      <aside className={styles.ip} aria-label={INFO.aria} data-testid="session-info">
        <div className={styles.ipHead} ref={head} tabIndex={-1}>
          <span>{INFO.head(no)}</span>
          <button type="button" className={styles.ipClose} aria-label={INFO.close} onClick={onClose}>
            <Icon name="close" size={16} />
          </button>
        </div>
        {!post || !s ? (
          <p className={styles.ipLoading} role="status">
            불러오는 중…
          </p>
        ) : (
          <div className={styles.ipBody}>
            <div className={styles.ipPic}>
              <SessionPic img={s.card.img} hidden={hidden} style={{ width: box.w, height: box.h }} />
            </div>
            {hidden && (
              <button type="button" className={styles.lkb} onClick={() => onSpoil(false)}>
                {SPOIL.reveal}
              </button>
            )}
            <h2 className={styles.ipTitle}>{post.title}</h2>
            {s.rule && <div className={styles.ipRule}>{s.rule}</div>}
            <div className={styles.ipBig}>
              {hmK(min)}
              <small>{INFO.days(s.dates.length)}</small>
            </div>
            <div className={styles.ipDates}>
              {s.dates.map((x, i) => (
                <div key={`${x.d}-${i}`}>
                  <span>{dK(x.d)}</span>
                  <span>{hmK(x.min)}</span>
                </div>
              ))}
            </div>
            {s.who.length > 0 && (
              <>
                <p className={styles.ipLab}>{INFO.who}</p>
                <div className={styles.ipWho}>
                  {s.who.map((w, i) => (
                    <span key={`${w}-${i}`}>{w}</span>
                  ))}
                </div>
              </>
            )}
            {post.tags.length > 0 && (
              <>
                <p className={styles.ipLab}>{INFO.tags}</p>
                <div className={styles.ipTags}>
                  {post.tags.map((t) => (
                    <button key={t} type="button" className={styles.chip} onClick={() => onTag(t)}>
                      #{t}
                    </button>
                  ))}
                </div>
              </>
            )}
            {links && (
              <>
                <p className={styles.ipLab}>{INFO.links}</p>
                {links}
              </>
            )}
            {s.memo && (
              <>
                <p className={styles.ipLab}>{INFO.memo}</p>
                <p className={styles.ipMemo}>{s.memo}</p>
              </>
            )}
            <div className={styles.ipOwn}>
              <button type="button" className={styles.lkb} aria-pressed={hidden} onClick={() => onSpoil(!hidden)}>
                {hidden ? SPOIL.off : SPOIL.on}
              </button>
              {canEdit && (
                <button type="button" className={styles.lkb} onClick={onEdit}>
                  {INFO.edit}
                </button>
              )}
              {canTrash && (
                <button type="button" className={styles.lkb} onClick={(e) => askDelete(e.currentTarget)}>
                  {INFO.del}
                </button>
              )}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
