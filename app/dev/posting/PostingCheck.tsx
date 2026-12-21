"use client";

/**
 * 포스팅 게시판 눌러 보기(F7 확인용) — 포스팅 게시판마다 목록 모양(리스트 · 썸네일 목록 · 사진 카드)과 게시판 댓글 켬 / 끔을 바꿔요.
 * 값은 가짜 자료를 "서버 바깥에서" 바로 바꿔요(보는 사람 바꾸기 도구와 같은 손잡이). 진짜는 제어판(F20)이에요.
 */

import Link from "@/components/common/Link";
import { useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { useSessionVersion } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { readPostingBoards, setPostingBoard } from "@/dev/viewer-switch/controls";
import styles from "../dev.module.css";

const THEME_LABEL = { list: "리스트", thumb: "썸네일 목록", photo: "사진 카드" } as const;

const noop = () => () => {};

export function PostingCheck() {
  useSessionVersion(); // 가짜 자료가 바뀌면 다시 그려요
  // 가짜 자료는 이 브라우저 안에만 있어서 서버가 미리 그린 모습과 다를 수 있어요 — 브라우저에서만 그려요
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return null;
  return <Boards />;
}

function Boards() {
  const boards = readPostingBoards();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면</span>
        </Link>
        <h1 className={styles.h1}>포스팅 게시판 눌러 보기 (F7)</h1>
        <p className={styles.meta}>
          게시판마다 목록 모양과 댓글 켬 / 끔을 바꿔 봐요(진짜는 제어판 › 게시판 — F20). 목록 모양을 바꾸면 한 쪽 개수도 그 모양의 처음 값으로 바뀌어요(리스트 8 · 썸네일 6 · 사진 카드 9 · 폰은 모두 6). 여기서 바꾼 값은 이 브라우저 안에만 있어요.
        </p>
      </header>
      {boards.map((b) => (
        <section key={b.id} className={styles.box} aria-labelledby={`pb-${b.id}`} data-testid="posting-board-check">
          <h2 id={`pb-${b.id}`} className={styles.h2}>
            {b.name} · 한 쪽에 PC {b.per_pc}개 · 폰 {b.per_mob}개
          </h2>
          <div className={styles.row} role="group" aria-label={`${b.name} 목록 모양`}>
            {(Object.keys(THEME_LABEL) as (keyof typeof THEME_LABEL)[]).map((t) => (
              <Button key={t} tone={b.theme === t ? "solid" : "plain"} aria-pressed={b.theme === t} onClick={() => setPostingBoard(b.id, { theme: t })}>
                {THEME_LABEL[t]}
              </Button>
            ))}
          </div>
          <div className={styles.row}>
            <Button tone={b.comments === "on" ? "solid" : "plain"} aria-pressed={b.comments === "on"} onClick={() => setPostingBoard(b.id, { comments: b.comments === "on" ? "off" : "on" })}>
              {b.name} 댓글 {b.comments === "on" ? "켬" : "끔"}
            </Button>
            <ButtonLink href={ROUTES.board(b.id)}>{b.name} 게시판 열기</ButtonLink>
          </div>
        </section>
      ))}
    </div>
  );
}
