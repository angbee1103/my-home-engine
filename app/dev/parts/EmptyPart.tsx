"use client";

import { useState } from "react";
import { BoardEmpty, EmptyState } from "@/components/common/EmptyState";
import { DoorGate } from "@/components/common/Gate";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BOARD_KINDS_V1, type BoardKind } from "@/lib/config/keys";
import { ADMIN_EMPTY, TODO_DONE_EMPTY } from "@/lib/text/empty";
import styles from "./parts.module.css";

type V1Kind = Exclude<BoardKind, "world">;
const KIND_LABEL: Record<V1Kind, string> = { posting: "포스팅", album: "앨범", memo: "메모", pair: "페어", card: "프로필", todo: "투두", session: "TRPG" };
const STATES = [
  { key: "none", label: "하나도 없음" },
  { key: "q", label: "검색 결과 없음" },
  { key: "tag", label: "태그 결과 없음" },
  { key: "gate", label: "볼 수 없음" },
] as const;

/** 빈 화면 세 가지(D4 3-2) */
export function EmptyPart() {
  const toast = useToast();
  const [kind, setKind] = useState<V1Kind>("posting");
  const [state, setState] = useState<(typeof STATES)[number]["key"]>("none");
  const [canWrite, setCanWrite] = useState(true);

  return (
    <div className={styles.grid}>
      <section className={styles.box} aria-labelledby="t-empty">
        <h2 id="t-empty" className={styles.h2}>
          게시판 목록이 비었을 때
        </h2>
        <p className={styles.note}>
          하나도 없으면 &ldquo;아직 ○○ 없어요&rdquo; + 첫 글 버튼(쓸 수 있는 사람에게만). 검색 · 태그로 걸렀는데 없으면 &ldquo;맞는 ○○ 없어요&rdquo;. 볼 수
          없으면 못 들어가는 화면이에요. 빈 화면에서는 쪽 번호가 숨어요.
        </p>
        <div className={styles.stack}>
          <div className={styles.seg} role="group" aria-label="게시판 종류">
            {(BOARD_KINDS_V1 as readonly V1Kind[]).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
                {KIND_LABEL[k]}
              </button>
            ))}
          </div>
          <div className={styles.seg} role="group" aria-label="경우">
            {STATES.map((s) => (
              <button key={s.key} type="button" aria-pressed={state === s.key} onClick={() => setState(s.key)}>
                {s.label}
              </button>
            ))}
          </div>
          <label className={styles.check}>
            <input type="checkbox" checked={canWrite} onChange={(e) => setCanWrite(e.target.checked)} />
            <span>쓸 수 있는 사람으로 보기(진짜 화면은 권한 함수가 정해요)</span>
          </label>
        </div>
        <div style={{ marginTop: 12, border: "1px dashed var(--c-line-soft)" }} data-testid="empty-preview">
          {state === "gate" ? (
            <DoorGate error="forbidden" />
          ) : (
            <BoardEmpty
              kind={kind}
              filter={state === "q" ? { q: "봄" } : state === "tag" ? { tag: "산책" } : undefined}
              first={canWrite ? { onClick: () => toast.show("첫 글 버튼은 그 게시판의 쓰기 화면으로 가요(게시판 묶음에서 이어요)") } : null}
            />
          )}
        </div>
      </section>

      <section className={styles.box} aria-labelledby="t-empty2">
        <h2 id="t-empty2" className={styles.h2}>
          그 밖의 빈 화면
        </h2>
        <p className={styles.note}>투두 · 위시의 완료 탭과 제어판의 빈 화면 글이에요(시안 글 그대로).</p>
        <div style={{ display: "grid", gap: 0 }}>
          <EmptyState text={TODO_DONE_EMPTY.todo} />
          <EmptyState text={TODO_DONE_EMPTY.wish} />
          {Object.values(ADMIN_EMPTY).map((t) => (
            <EmptyState key={t} text={t} />
          ))}
        </div>
      </section>
    </div>
  );
}
