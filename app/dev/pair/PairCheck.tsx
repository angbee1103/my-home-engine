"use client";

/**
 * 페어 게시판 눌러 보기(F11 확인용) — 페어 게시판의 목록 모양(영수증 · CD · 티켓 · 띠지 · 미니멀)과 목록 글자 폰트를 바꿔요.
 * 값은 가짜 자료를 "서버 바깥에서" 바로 바꿔요(보는 사람 바꾸기 도구와 같은 손잡이). 진짜는 제어판(F20)이에요.
 */

import Link from "@/components/common/Link";
import { useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { BASE_FONTS, LIST_THEMES } from "@/lib/config/keys";
import type { PairListTheme } from "@/lib/data/pair";
import { useSessionVersion } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { FONT_NAME } from "@/lib/text/card";
import { LIST_THEME_NAME } from "@/lib/text/pair";
import { readPairBoards, setPairBoard } from "@/dev/viewer-switch/controls";
import styles from "../dev.module.css";

const noop = () => () => {};

export function PairCheck() {
  useSessionVersion(); // 가짜 자료가 바뀌면 다시 그려요
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return null;
  return <Boards />;
}

function Boards() {
  const boards = readPairBoards();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면</span>
        </Link>
        <h1 className={styles.h1}>페어 게시판 눌러 보기 (F11)</h1>
        <p className={styles.meta}>게시판마다 목록 모양과 목록 글자 폰트를 바꿔 봐요(진짜는 제어판 › 게시판 — F20). 여기서 바꾼 값은 이 브라우저 안에만 있어요.</p>
      </header>
      {boards.map((b) => (
        <section key={b.id} className={styles.box} aria-labelledby={`pr-${b.id}`} data-testid="pair-board-check">
          <h2 id={`pr-${b.id}`} className={styles.h2}>
            {b.name}
          </h2>
          <div className={styles.row} role="group" aria-label={`${b.name} 목록 모양`}>
            {LIST_THEMES.pair.map((t) => (
              <Button key={t} tone={b.theme === t ? "solid" : "plain"} aria-pressed={b.theme === t} onClick={() => setPairBoard(b.id, { theme: t })}>
                {LIST_THEME_NAME[t as PairListTheme]}
              </Button>
            ))}
          </div>
          <div className={styles.row} role="group" aria-label={`${b.name} 목록 글자 폰트`}>
            <Button tone={b.font === null ? "solid" : "plain"} aria-pressed={b.font === null} onClick={() => setPairBoard(b.id, { font: null })}>
              글자 폰트 · 테마 기본
            </Button>
            {BASE_FONTS.map((f) => (
              <Button key={f} tone={b.font === f ? "solid" : "plain"} aria-pressed={b.font === f} onClick={() => setPairBoard(b.id, { font: f })}>
                {FONT_NAME[f]}
              </Button>
            ))}
          </div>
          <div className={styles.row}>
            <ButtonLink href={ROUTES.board(b.id)}>{b.name} 게시판 열기</ButtonLink>
          </div>
        </section>
      ))}
    </div>
  );
}
