"use client";

/**
 * 세션 한 장의 링크 줄(시안 9-1 플레이리스트 · 로그북 펼친 줄 · 정보창).
 *
 * - 티알방 · 타래 = 바깥 링크(https만 — 문이 검사) · **새 창 안전 설정**(rel="noopener noreferrer" — 23 문서 2장 11번).
 * - 백업 로그: 있으면 [백업 로그 보기](누구나 — 로그도 세션의 공개 범위를 따라가요) /
 *   없으면 [+ 로그 가져오기](그 세션을 고칠 수 있는 사람만 — D4 4-7) · 그 밖의 사람에게는 버튼이 없어요.
 * - [정보 전체] = 정보창 열기(보기 안에서만 · onAll).
 */

import Link from "@/components/common/Link";
import { Icon } from "@/components/icons/Icon";
import type { BoardItem } from "@/lib/data";
import { ROUTES } from "@/lib/routes";
import { INFO, PLAY } from "@/lib/text/session";
import type { SessionCard } from "./views/types";
import styles from "./session.module.css";

type Props = {
  board: BoardItem;
  card: SessionCard;
  canEdit: boolean;
  /** 폰 로그북의 글자 링크 모양(시안 9-2) */
  compact?: boolean;
  /** 정보창 안에서는 세로로 한 줄씩(시안 9-1 .tlist) */
  column?: boolean;
  onAll?: () => void;
};

export function SessionLinks({ board, card, canEdit, compact = false, column = false, onAll }: Props) {
  const { s } = card;
  const roomName = s.room.name || INFO.roomDefault;
  return (
    <div className={[styles.links, compact ? styles.linksCompact : "", column ? styles.linksColumn : ""].join(" ")} onClick={(e) => e.stopPropagation()}>
      {s.room.url && (
        <a className={[styles.lkb, styles.lkbPri].join(" ")} href={s.room.url} target="_blank" rel="noopener noreferrer" aria-label={`${roomName} · ${INFO.newTab}`}>
          <span>{roomName}</span>
          <Icon name="external" size={12} />
        </a>
      )}
      {s.threads.map((t, i) => {
        const name = t.n || INFO.threadDefault;
        return (
          <a key={`${t.u}-${i}`} className={styles.lkb} href={t.u} target="_blank" rel="noopener noreferrer" aria-label={`${name} · ${INFO.newTab}`}>
            <span>{name}</span>
            <Icon name="external" size={12} />
          </a>
        );
      })}
      {s.has_log ? (
        <Link className={styles.lkb} href={ROUTES.sessionLog(board.id, card.id)}>
          <span>{INFO.logView}</span>
        </Link>
      ) : canEdit ? (
        <Link className={styles.lkb} href={ROUTES.sessionLogImport(board.id, card.id)}>
          <span>{INFO.logImport}</span>
        </Link>
      ) : null}
      {onAll && (
        <button type="button" className={styles.lkb} onClick={onAll}>
          {PLAY.all}
        </button>
      )}
    </div>
  );
}
