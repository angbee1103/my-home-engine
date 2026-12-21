"use client";

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { get_board, list_posts } from "@/lib/data";
import { boardTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import { visLabel } from "@/lib/text/labels";
import { GateText } from "./GateText";
import styles from "./peek.module.css";

/** 게시판 하나의 목록 — 잠금 줄 · 전체 N · 태그 · 검색 · 쪽 번호가 보는 사람마다 어떻게 오는지 봐요 */
export function BoardPeek({ boardId, onOpen }: { boardId: string; onOpen: (id: string) => void }) {
  const ask = useCan();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [typed, setTyped] = useState("");
  const [tag, setTag] = useState("");
  const board = useDoor("get_board", [boardId], () => get_board(boardId));
  const list = useDoor("list_posts", [boardId, page, q, tag], () => list_posts(boardId, { page, q, tag }));

  if (board.data && !board.data.ok) {
    return (
      <section className={styles.box} aria-label="게시판 목록">
        <GateText error={board.data.error} />
      </section>
    );
  }
  const b = board.data?.ok ? board.data.data : null;
  const r = list.data?.ok ? list.data.data : null;
  const canWrite = b ? ask("post.create", boardTargetOf(b)) : null;

  return (
    <section className={styles.box} aria-labelledby="peek-list">
      <h2 id="peek-list" className={styles.h2}>
        {b?.name ?? "…"} 목록 · 전체 {r?.total ?? "…"}
      </h2>
      <p className={styles.note}>
        [새 글 쓰기] 버튼: <b data-testid="can-write">{canWrite ? (isOk(canWrite) ? "보임" : "안 보임") : "…"}</b> · 이 게시판은{" "}
        {b ? `${b.view === "all" ? "누구나" : b.view === "member" ? "멤버부터" : "공동 작성자부터"} 봐요` : "…"}
      </p>

      <form
        className={styles.row}
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(typed.trim());
          setPage(1);
        }}
      >
        <input className={styles.field} value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="이 게시판에서 검색" placeholder="검색" />
        <button type="submit" className={styles.btn} aria-label="검색하기">
          <Icon name="search" size={18} />
        </button>
      </form>

      {r && r.tags.length > 0 && (
        <div className={styles.row} role="group" aria-label="태그로 거르기" style={{ marginTop: 8 }}>
          <button type="button" className={styles.btn} aria-pressed={tag === ""} onClick={() => (setTag(""), setPage(1))}>
            전체
          </button>
          {r.tags.map((t) => (
            <button key={t.name} type="button" className={styles.btn} aria-pressed={tag === t.name} onClick={() => (setTag(t.name), setPage(1))}>
              #{t.name} {t.count}
            </button>
          ))}
        </div>
      )}

      {r && r.rows.length === 0 && <p className={styles.status}>{q || tag ? "맞는 글이 없어요" : "아직 글이 없어요."}</p>}
      <ul className={styles.list} data-testid="post-rows">
        {r?.rows.map((row) =>
          "lock" in row ? (
            <li key={row.id}>
              <button type="button" className={styles.item} data-lock={row.lock} onClick={() => onOpen(row.id)}>
                <Icon name="lock" size={16} />
                <span className={styles.itemMain}>
                  {row.lock === "password" ? (
                    <>
                      {row.title} <span className={styles.small}>· {row.created_at.slice(0, 10)}</span>
                    </>
                  ) : (
                    "멤버에게만 보이는 글이에요 · 로그인하면 볼 수 있어요"
                  )}
                </span>
                <span className={styles.badge}>{row.lock === "password" ? "비밀번호 글" : "멤버 공개"}</span>
              </button>
            </li>
          ) : (
            <li key={row.id}>
              <button type="button" className={styles.item} onClick={() => onOpen(row.id)}>
                <span className={styles.itemMain}>
                  {row.title} <span className={styles.small}>· {row.author_name ?? "나간 멤버"}</span>
                </span>
                {row.vis !== "all" && <span className={styles.badge}>{visLabel(row.vis, b?.view)}</span>}
              </button>
            </li>
          ),
        )}
      </ul>

      {r && r.pages > 1 && (
        <nav className={styles.row} aria-label="쪽 번호" style={{ marginTop: 10 }}>
          {Array.from({ length: r.pages }, (_, i) => i + 1).map((n) => (
            <button key={n} type="button" className={styles.btn} aria-pressed={n === r.page} aria-label={`${n}쪽`} onClick={() => setPage(n)}>
              {n}
            </button>
          ))}
        </nav>
      )}
    </section>
  );
}
