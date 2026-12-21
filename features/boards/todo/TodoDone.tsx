"use client";

/**
 * 투두 / 위시의 완료(이룬 것) 탭(시안 7-1 · D4 4-6 "완료 탭은 끝낸 날짜별로 모여요").
 * 날짜 묶음 이름: "11월 18일 · 오늘" · "11월 17일 · 어제" · 그 밖은 날짜만(홈 시간대 — HOME_TZ).
 * 체크를 풀면 할 일(바라는 것)로 돌아가요 · ×로 지워요(쓴 사람 · 주인 · 공동 작성자). 편집 모드에서는 체크 칸이 고르기예요.
 */

import type { MouseEvent } from "react";
import type { PostItem } from "@/lib/data";
import { readTodo } from "@/lib/data/todo";
import { Icon } from "@/components/icons/Icon";
import { dayKey } from "@/lib/text/date";
import { doneGroupLabel, TODO } from "@/lib/text/todo";
import { CheckMark } from "./CheckMark";
import styles from "./todo.module.css";

type Props = {
  rows: PostItem[];
  editing: boolean;
  isPicked: (id: string) => boolean;
  canPick: (p: PostItem) => boolean;
  onPick: (id: string) => void;
  canEdit: (p: PostItem) => boolean;
  canDel: (p: PostItem) => boolean;
  onUncheck: (p: PostItem) => void;
  onDelete: (p: PostItem, anchor: HTMLElement) => void;
  tagShow: number;
};

export function TodoDone({ rows, editing, isPicked, canPick, onPick, canEdit, canDel, onUncheck, onDelete, tagShow }: Props) {
  const today = dayKey(new Date().toISOString());
  const groups: { key: string; items: PostItem[] }[] = [];
  for (const p of rows) {
    const k = dayKey(readTodo(p.data).done_at ?? p.updated_at);
    const g = groups.find((x) => x.key === k);
    if (g) g.items.push(p);
    else groups.push({ key: k, items: [p] });
  }
  return (
    <div className={styles.doneList} data-testid="todo-done">
      {groups.map((g) => (
        <section key={g.key} className={styles.dg}>
          <h3>{doneGroupLabel(g.key, today)}</h3>
          {g.items.map((p) => {
            const tags = p.tags.slice(0, tagShow);
            const more = p.tags.length - tags.length;
            return (
              <div key={p.id} className={styles.dn} data-testid="todo-done-item" data-sel={editing && isPicked(p.id) ? "true" : "false"}>
                {editing ? (
                  <button type="button" className={styles.ck} role="checkbox" aria-checked={isPicked(p.id)} aria-label={TODO.pick(p.title)} disabled={!canPick(p)} onClick={() => onPick(p.id)}>
                    <CheckMark checked={isPicked(p.id)} pick />
                  </button>
                ) : (
                  <button type="button" className={styles.ck} role="checkbox" aria-checked="true" aria-label={TODO.uncheck(p.title)} disabled={!canEdit(p)} onClick={() => onUncheck(p)}>
                    <CheckMark checked />
                  </button>
                )}
                <span className={styles.dt}>{p.title}</span>
                <span className={styles.tgs}>
                  {tags.map((t) => (
                    <span key={t} className={styles.tg}>
                      #{t}
                    </span>
                  ))}
                  {more > 0 && <span className={[styles.tg, styles.tmore].join(" ")}>+{more}</span>}
                </span>
                {!editing && canDel(p) && (
                  <button type="button" className={styles.xd} aria-label={TODO.delOne(p.title)} onClick={(e: MouseEvent<HTMLButtonElement>) => onDelete(p, e.currentTarget)}>
                    <Icon name="close" size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
