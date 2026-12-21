"use client";

import { useState } from "react";
import { Blocked, ByAnswer } from "@/components/common/Blocked";
import { Button } from "@/components/common/Button";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { BoardEmpty } from "@/components/common/EmptyState";
import { DoorGate } from "@/components/common/Gate";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import { list_boards, list_posts, post_trash, trash_list, trash_purge, trash_restore, type PostItem } from "@/lib/data";
import { notifySessionChanged } from "@/lib/data/session";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor } from "@/lib/data/useDoor";
import type { BoardItem, ListRow } from "@/lib/data/types";
import type { BoardKind } from "@/lib/config/keys";

type V1Kind = Exclude<BoardKind, "world">;
import { withJosa } from "@/lib/text/josa";
import styles from "./parts.module.css";

const refresh = () => notifySessionChanged(false);
const isPost = (r: ListRow): r is PostItem => !("lock" in r);

/** 지우기 세 갈래(D4 3-1) */
export function DeletePart() {
  return (
    <div className={styles.grid}>
      <TrashDemo />
      <div className={styles.stack}>
        <SoftDemo />
        <HardDemo />
      </div>
    </div>
  );
}

/* ── 가. 휴지통으로 가는 것 — 진짜(가짜) 자료로 ───────────────── */

function TrashDemo() {
  const ask = useCan();
  const del = useDelete();
  const boards = useDoor("list_boards", [], list_boards);
  const list = (boards.data?.ok ? boards.data.data : []).filter((b): b is BoardItem & { kind: V1Kind } => b.t === "board" && b.kind !== null && b.kind !== "world");
  const [boardId, setBoardId] = useState<string>("");
  const board = list.find((b) => b.id === boardId) ?? list[0];
  const posts = useDoor("list_posts", [board?.id], () => list_posts(board!.id, { all: true }), !!board);
  const [sel, setSel] = useState<Record<string, boolean>>({});

  const rows = posts.data?.ok ? posts.data.data.rows : [];
  const deletable = (p: PostItem) => !!board && isOk(ask("post.trash", postTargetOf(p, board)));
  const picked = rows.filter(isPost).filter((p) => sel[p.id] && deletable(p));
  const canWrite = board ? isOk(ask("post.create", boardTargetOf(board))) : false;

  const trashIds = (ids: string[], anchor: HTMLElement | null, single?: PostItem) =>
    del.ask({
      kind: "trash",
      verb: "삭제",
      anchor,
      lines: single ? [`글 1개 · "${single.title}"`, "이 글과 댓글이 지워져요."] : [`글 ${ids.length}개를 삭제해요.`, "글에 달린 댓글도 같이 지워져요."],
      count: ids.length,
      unit: "개",
      run: () => post_trash(ids),
      restore: () => trash_restore(ids),
      after: () => {
        setSel({});
        refresh();
      },
    });

  return (
    <section className={styles.box} aria-labelledby="t-trash">
      <h2 id="t-trash" className={styles.h2}>
        가. 휴지통으로 가는 것
      </h2>
      <p className={styles.note}>
        묻고 → 바로 휴지통으로 → 알림의 [되돌리기]는 방금 그것만 되살려요. 한 줄의 [삭제]는 누른 버튼 아래 작은 창, 여러 개는 가운데 창이에요.
        지울 수 없는 글은 고를 수도 없어요(보는 사람을 바꿔 보세요). 다 지우면 빈 화면이 나와요.
      </p>
      <div className={styles.seg} role="group" aria-label="게시판">
        {list.map((b) => (
          <button key={b.id} type="button" aria-pressed={b.id === board?.id} onClick={() => setBoardId(b.id)}>
            {b.name}
          </button>
        ))}
      </div>

      {posts.data && !posts.data.ok && posts.data.error !== "locked" && <DoorGate error={posts.data.error === "notfound" ? "notfound" : "forbidden"} />}

      {posts.data?.ok && (
        <>
          <div className={styles.row} style={{ margin: "10px 0" }}>
            <span className={styles.small} data-testid="trash-total">
              전체 {posts.data.data.total}
            </span>
            {picked.length > 0 ? (
              <Button tone="solid" onClick={() => trashIds(picked.map((p) => p.id), null)}>
                고른 {picked.length}개 삭제
              </Button>
            ) : (
              <Blocked reason="none_selected">고른 것 삭제</Blocked>
            )}
          </div>
          {rows.length === 0 ? (
            <BoardEmpty kind={board!.kind} first={canWrite ? { onClick: () => undefined } : null} />
          ) : (
            <ul className={styles.list} data-testid="trash-rows">
              {rows.map((r) =>
                isPost(r) ? (
                  <li key={r.id} className={styles.item}>
                    {deletable(r) ? (
                      <label className={styles.check}>
                        <input type="checkbox" checked={!!sel[r.id]} onChange={(e) => setSel((s) => ({ ...s, [r.id]: e.target.checked }))} aria-label={`${r.title} 고르기`} />
                      </label>
                    ) : (
                      <span className={styles.check} aria-hidden="true" />
                    )}
                    <span className={styles.itemMain}>{r.title}</span>
                    <ByAnswer answer={ask("post.trash", postTargetOf(r, board!))} onClick={(e) => trashIds([r.id], e.currentTarget, r)}>
                      삭제
                    </ByAnswer>
                  </li>
                ) : (
                  <li key={r.id} className={styles.item}>
                    <span className={styles.check} aria-hidden="true" />
                    <span className={styles.itemMain}>{r.lock === "password" ? `${r.title} · 비밀번호 글` : "멤버에게만 보이는 글이에요"}</span>
                  </li>
                ),
              )}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

/* ── 나. 휴지통에 안 가는 작은 것 — 예시(저장 안 됨) ────────── */

const SAMPLE_EVENTS = ["정기 모임", "여행 계획", "생일"];

function SoftDemo() {
  const del = useDelete();
  const [items, setItems] = useState(SAMPLE_EVENTS);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [log, setLog] = useState<string[]>([]);
  const shown = items.filter((x) => !hidden[x]);
  const toggle = (name: string, on: boolean) => setHidden((h) => ({ ...h, [name]: on }));

  return (
    <section className={styles.box} aria-labelledby="t-soft">
      <h2 id="t-soft" className={styles.h2}>
        나. 휴지통에 안 가는 작은 것
      </h2>
      <p className={styles.note}>
        일정 · 디데이 · 컬러 세트처럼 작은 것. 알림이 떠 있는 동안은 화면에서만 숨기고, 알림이 사라지면(또는 다른 알림에 밀려나면) 그때 진짜로
        지워요. 예시라 저장되지 않아요.
      </p>
      <ul className={styles.list} data-testid="soft-rows">
        {shown.map((name) => (
          <li key={name} className={styles.item}>
            <span className={styles.itemMain}>{name}</span>
            <Button
              onClick={(e) =>
                del.ask({
                  kind: "soft",
                  verb: "빼기",
                  anchor: e.currentTarget,
                  question: `이 일정을 뺄까요? "${name}"`,
                  doneText: `${withJosa(name, "을/를")} 뺐어요`,
                  hide: () => toggle(name, true),
                  unhide: () => toggle(name, false),
                  commit: () => {
                    setItems((xs) => xs.filter((x) => x !== name));
                    setLog((l) => [`진짜로 지움: ${name}`, ...l]);
                    return { ok: true, data: null };
                  },
                })
              }
            >
              빼기
            </Button>
          </li>
        ))}
      </ul>
      {shown.length === 0 && <p className={styles.small}>모두 뺐어요.</p>}
      <div className={styles.row} style={{ marginTop: 8 }}>
        <Button
          tone="text"
          onClick={() => {
            setItems(SAMPLE_EVENTS);
            setHidden({});
            setLog([]);
          }}
        >
          예시 처음으로
        </Button>
      </div>
      <ul className={styles.log} aria-label="지운 기록" data-testid="soft-log">
        {log.length === 0 ? <li>아직 진짜로 지운 것이 없어요.</li> : log.map((l, i) => <li key={`${l}-${i}`}>{l}</li>)}
      </ul>
    </section>
  );
}

/* ── 다. 되돌릴 수 없는 것 — 휴지통의 영구 삭제(진짜(가짜) 자료) + 글자 쓰기 예시 ── */

function HardDemo() {
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const trash = useDoor("trash_list", [], trash_list);
  const items = trash.data?.ok ? trash.data.data : [];

  return (
    <section className={styles.box} aria-labelledby="t-hard">
      <h2 id="t-hard" className={styles.h2}>
        다. 되돌릴 수 없는 것
      </h2>
      <p className={styles.note}>
        &ldquo;되돌릴 수 없어요&rdquo;를 적고, 알림에는 [되돌리기]가 없어요. 아래는 지금 보는 사람의 휴지통이에요. 공동 작성자에게 게시판 줄의 [영구
        삭제]는 안 보여요(X1-11).
      </p>
      {trash.data && !trash.data.ok ? (
        <p className={styles.small}>이 사람은 휴지통이 없어요.</p>
      ) : (
        <ul className={styles.list} data-testid="hard-rows">
          {items.length === 0 && <li className={styles.item}>휴지통이 비었어요</li>}
          {items.map((it) => (
            <li key={it.id} className={styles.item}>
              <span className={styles.itemMain}>
                {it.label}
                <span className={styles.chip}>{it.kind === "board" ? "게시판" : it.kind === "comment" ? "댓글" : "글"}</span>
              </span>
              <ByAnswer
                answer={ask("trash.purge", it)}
                tone="danger"
                onClick={(e) =>
                  del.ask({
                    kind: "hard",
                    verb: "지우기",
                    anchor: e.currentTarget,
                    question: "1개를 영구 삭제할까요?",
                    lines: ["휴지통에서도 사라지고 되돌릴 수 없어요. 사진은 저장소에서도 지워져요."],
                    confirmLabel: "영구 삭제",
                    doneText: "1개를 영구 삭제했어요",
                    run: () => trash_purge([it.id]),
                    after: refresh,
                  })
                }
              >
                영구 삭제
              </ByAnswer>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.row} style={{ marginTop: 10 }}>
        <Button
          tone="danger"
          onClick={() =>
            del.ask({
              kind: "hard",
              verb: "지우기",
              question: "휴지통을 비울까요?",
              lines: ["보이는 것만 지워져요. (예시 — 진짜로 비우지는 않아요)"],
              typed: "비우기",
              confirmLabel: "비우기",
              doneText: "휴지통을 비웠어요 (예시)",
              run: async () => ({ ok: true, data: null }),
            })
          }
        >
          글자를 써야 하는 창 (예시)
        </Button>
        <Button tone="text" onClick={() => toast.show("[가짜 자료 처음으로]는 왼쪽 아래 막대에 있어요")}>
          지운 것을 처음으로 되돌리려면?
        </Button>
      </div>
    </section>
  );
}
