"use client";

/**
 * 세션 게시판 눌러 보기(F13 확인용) — TRPG 세션 게시판의 보기 방식(아카이브 그리드 · 플레이리스트 · 로그북 표 · 카드 상자 · 띠 진열)을 바꿔요.
 * 값은 가짜 자료를 "서버 바깥에서" 바로 바꿔요(보는 사람 바꾸기 도구와 같은 손잡이). 진짜는 제어판(F20)이에요.
 */

import Link from "@/components/common/Link";
import { useSyncExternalStore } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { LIST_THEMES } from "@/lib/config/keys";
import { useSessionVersion } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { VIEW_LABEL } from "@/lib/text/session";
import { readSessionBoards, setSessionBoard } from "@/dev/viewer-switch/controls";
import styles from "../dev.module.css";

const noop = () => () => {};

export function SessionCheck() {
  useSessionVersion(); // 가짜 자료가 바뀌면 다시 그려요
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted) return null;
  return <Boards />;
}

function Boards() {
  const boards = readSessionBoards();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/dev" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>확인용 화면</span>
        </Link>
        <h1 className={styles.h1}>세션 게시판 눌러 보기 (F13)</h1>
        <p className={styles.meta}>게시판마다 보기 방식을 바꿔 봐요(진짜는 제어판 › 게시판 — F20). 여기서 바꾼 값은 이 브라우저 안에만 있어요.</p>
      </header>
      {boards.map((b) => (
        <section key={b.id} className={styles.box} aria-labelledby={`ss-${b.id}`} data-testid="session-board-check">
          <h2 id={`ss-${b.id}`} className={styles.h2}>
            {b.name}
          </h2>
          <div className={styles.row} role="group" aria-label={`${b.name} 보기 방식`}>
            {LIST_THEMES.session.map((t) => (
              <Button key={t} tone={b.view === t ? "solid" : "plain"} aria-pressed={b.view === t} onClick={() => setSessionBoard(b.id, t)}>
                {VIEW_LABEL[t]}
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
