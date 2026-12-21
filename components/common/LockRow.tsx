"use client";

/**
 * 잠금 줄 두 가지(D4 3-6 · D3 13장 ②) — 그 글을 못 읽는 사람이 목록에서 보는 줄이에요.
 *
 * | | 비밀번호 글 | 멤버 공개 글 |
 * | 보이는 것 | 자물쇠 + 제목 · 날짜 | 자물쇠 + 안내 문장(제목 · 날짜 없음) |
 * | 누르면 | 비밀번호 창 | 손님 = 로그인 화면(로그인하면 그 글로) · 그 밖 = 그 글의 주소(못 들어가는 화면) |
 *
 * 문이 잠금 줄에 실어 주는 칸만 그려요(비밀번호 글 = id · vis · title · created_at / 멤버 공개 = id · vis).
 * 본문 · 사진 · 대표 그림 · 댓글 수 · 태그 · 쓴 사람은 문이 처음부터 안 보내요.
 *
 * look: row = 글자 줄(리스트 · 썸네일 목록 · 메모 · 투두) / tile = 사진 자리가 있는 카드(사진 카드 · 앨범 · 프로필 · 페어 · 세션)
 * caption={false}: tile 아래 제목 · 날짜 줄 없이 칸만(앨범 — 제목 · 날짜는 화면 읽기 도구의 이름에만 남아요)
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import type { Role } from "@/lib/config/keys";
import type { LockRow } from "@/lib/data";
import { ROUTES } from "@/lib/routes";
import { listDate } from "@/lib/text/date";
import { LOCK_MEMBER_SHORT, LOCK_PASSWORD_TILE, memberLockText } from "@/lib/text/list";
import { PasswordDialog } from "./PasswordDialog";
import styles from "./lock.module.css";

type Props = {
  row: LockRow;
  look?: "row" | "tile";
  /** 보는 사람의 역할(멤버 공개 줄의 글 · 누를 곳이 달라요) */
  role: Role;
  /** 그 글의 주소(로그인 뒤 돌아올 곳 · 못 들어가는 화면) */
  postHref: string;
  /** 비밀번호가 맞아 글이 열렸을 때 */
  onUnlocked: (id: string) => void;
  /** 사진 자리의 비율(tile) — 처음 값 4 / 3 */
  ratio?: string;
  /** tile 아래 제목 · 날짜 줄 — 앨범은 칸만 두고 이 줄을 빼요(2026-12-02 · 다른 칸처럼 정방형 하나로) */
  caption?: boolean;
};

export function LockRowItem({ row, look = "row", role, postHref, onUnlocked, ratio = "4 / 3", caption = true }: Props) {
  const [asking, setAsking] = useState(false);
  const tile = look === "tile";

  if (row.lock === "member") {
    const href = role === "guest" ? ROUTES.login(postHref) : postHref;
    const text = memberLockText(role);
    return (
      <Link href={href} className={tile ? styles.tile : styles.row} data-lock="member" data-testid="lock-row">
        {tile ? (
          <span className={styles.cover} style={{ aspectRatio: ratio } as CSSProperties}>
            <Icon name="lock" size={18} />
            <span className={styles.coverText} data-long="1">
              {text}
            </span>
            <span className={styles.coverShort} aria-hidden="true">
              {LOCK_MEMBER_SHORT}
            </span>
          </span>
        ) : (
          <>
            <Icon name="lock" size={16} />
            <span className={styles.main}>{text}</span>
          </>
        )}
      </Link>
    );
  }

  const date = listDate(row.created_at);
  return (
    <>
      <button
        type="button"
        className={tile ? styles.tile : styles.row}
        data-lock="password"
        data-testid="lock-row"
        aria-haspopup="dialog"
        aria-label={`${row.title} · ${LOCK_PASSWORD_TILE} · ${date}`}
        onClick={() => setAsking(true)}
      >
        {tile ? (
          <>
            <span className={styles.cover} style={{ aspectRatio: ratio } as CSSProperties}>
              <Icon name="lock" size={18} />
              <span className={styles.coverText}>{LOCK_PASSWORD_TILE}</span>
            </span>
            {caption && (
              <span className={styles.caption}>
                <span className={styles.title}>{row.title}</span>
                <span className={styles.date}>{date}</span>
              </span>
            )}
          </>
        ) : (
          <>
            <Icon name="lock" size={16} />
            <span className={styles.main}>
              <span className={styles.title}>{row.title}</span>
              <span className={styles.chip}>{LOCK_PASSWORD_TILE}</span>
            </span>
            <span className={styles.date}>{date}</span>
          </>
        )}
      </button>
      <PasswordDialog
        open={asking}
        postId={row.id}
        onClose={() => setAsking(false)}
        onOpened={(id) => {
          setAsking(false);
          onUnlocked(id);
        }}
      />
    </>
  );
}
