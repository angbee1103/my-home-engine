"use client";

/**
 * 빈 화면(D4 3-2) — 하나도 없음 · 맞는 것 없음.
 * "볼 수 없음"은 여기가 아니라 `Gate`예요.
 *
 * 첫 글 버튼은 쓸 수 있는 사람에게만 넘겨요(화면이 can()으로 정함).
 * 빈 화면에서는 쪽 번호 · "한 페이지에 N개" 줄을 숨겨요(목록 틀 F3이 이 부품을 보고 숨겨요).
 */

import type { BoardKind } from "@/lib/config/keys";
import { EMPTY_TEXT, noMatchText } from "@/lib/text/empty";
import { Button, ButtonLink } from "./Button";
import styles from "./empty.module.css";

type FirstAction = { href: string } | { onClick: () => void };

export function EmptyState({ text, action, label }: { text: string; action?: FirstAction | null; label?: string }) {
  return (
    <div className={styles.empty} data-testid="empty">
      <p className={styles.text}>{text}</p>
      {action && label && (
        <p className={styles.action}>
          {"href" in action ? (
            <ButtonLink href={action.href} tone="solid">
              {label}
            </ButtonLink>
          ) : (
            <Button tone="solid" onClick={action.onClick}>
              {label}
            </Button>
          )}
        </p>
      )}
    </div>
  );
}

/** 게시판 목록의 빈 화면 — 종류와 거르기만 주면 글을 골라요 */
export function BoardEmpty({
  kind,
  filter,
  first,
}: {
  kind: Exclude<BoardKind, "world">;
  /** 검색어 · 태그(· 메모의 진행 상태)로 거른 중이면 "맞는 것 없음" — 거르지 않을 때는 넘기지 않아요 */
  filter?: { q?: string; tag?: string; other?: boolean };
  /** 쓸 수 있는 사람에게만 넘겨요 */
  first?: FirstAction | null;
}) {
  const t = EMPTY_TEXT[kind];
  const filtering = !!(filter?.q?.trim() || filter?.tag || filter?.other);
  if (filtering) return <EmptyState text={noMatchText(kind, filter)} />;
  return <EmptyState text={t.none} action={t.first ? first : null} label={t.first ?? undefined} />;
}
