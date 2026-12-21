"use client";

/**
 * 가져오기 4단계 — 장 나누기 · 줄 고치기(시안 9-5 · 9-6 ④).
 * - 줄을 누르면 [장 시작] [위와 합치기] [고치기] [지우기] · 지운 줄은 [되살리기](D4 4-7) · 고치는 중이면 [고침 끝]
 * - 90분 넘게 비는 곳에 "N시간 M분 뒤 [여기서 새 장]" · 위에 [90분 넘게 비면 새 장으로 나누기]
 * - 줄이 많으면 쪽으로 나눠 보여요(LOG_LIMITS.editPer — 시안은 일부 줄만 보여 줌)
 * - 위 도구 줄(굴려도 붙어 있음)에 [되돌리기] — 장 나누기 · 합치기 · 고치기 · 지우기를 바로 앞으로(요청 2026-12-04).
 *   글 칸 밖에서 Ctrl+Z(맥은 ⌘Z)도 같아요.
 */

import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { useToast } from "@/components/common/toast/ToastProvider";
import { LOG_LIMITS } from "@/lib/config/limits";
import { gapsOf } from "@/lib/data/log";
import type { EditRow, LineEdits } from "@/lib/log/build";
import { stampText } from "@/lib/text/date";
import { S4 } from "@/lib/text/log";
import type { ImportApi } from "./useImport";
import s from "./import.module.css";

const without = <T,>(o: Record<number, T>, k: number) => {
  const c = { ...o };
  delete c[k];
  return c;
};

export function StepLines({ api }: { api: ImportApi }) {
  const toast = useToast();
  const [sel, setSel] = useState<number | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  const rows = api.rows;
  const gaps = useMemo(() => gapsOf(rows), [rows]);
  const gapKeys = useMemo(() => [...gaps.keys()].filter((i) => rows[i] && rows[i]!.chapter === null), [gaps, rows]);
  const pages = Math.max(1, Math.ceil(rows.length / LOG_LIMITS.editPer));
  const p = Math.min(page, pages - 1);
  const from = p * LOG_LIMITS.editPer;
  const shown = rows.slice(from, from + LOG_LIMITS.editPer);
  const set = (fn: (e: LineEdits) => LineEdits, g?: string) => api.changeEdits(fn, g);
  const undo = () => {
    if (api.undo()) toast.show(S4.undone);
  };
  // 글 칸 밖에서 Ctrl+Z · ⌘Z = 되돌리기(글 칸 안에서는 그 칸의 되돌리기)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.key.toLowerCase() !== "z") return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      e.preventDefault();
      if (api.undo()) toast.show(S4.undone);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [api, toast]);
  const speakerColor = (who: string) => api.speakers.find((x) => x.name === who)?.color ?? "#888888";

  const autoSplit = () => {
    set((e) => {
      const chap = { ...e.chap };
      for (const i of gapKeys) chap[rows[i]!.key] = S4.chapNext;
      return { ...e, chap };
    });
    toast.show(S4.split(gapKeys.length));
  };

  const actions = (r: EditRow, i: number) => {
    if (editing === r.key)
      return (
        <button type="button" onClick={() => setEditing(null)}>
          {S4.editDone}
        </button>
      );
    if (r.del)
      return (
        <button type="button" onClick={() => set((e) => ({ ...e, del: without(e.del, r.key) }))}>
          {S4.undel}
        </button>
      );
    return (
      <>
        {r.chapter === null && (
          <button type="button" onClick={() => set((e) => ({ ...e, chap: { ...e.chap, [r.key]: S4.chapNew } }))}>
            {S4.chapStart}
          </button>
        )}
        {from + i > 0 && (
          <button type="button" onClick={() => (set((e) => ({ ...e, merge: { ...e.merge, [r.key]: true } })), setSel(null))}>
            {S4.merge}
          </button>
        )}
        <button type="button" onClick={() => setEditing(r.key)}>
          {S4.edit}
        </button>
        <button type="button" onClick={() => set((e) => ({ ...e, del: { ...e.del, [r.key]: true } }))}>
          {S4.del}
        </button>
      </>
    );
  };

  if (!rows.length)
    return (
      <div className={s.stepBody}>
        <h3>{S4.head}</h3>
        <p className={s.help}>{S4.noLines}</p>
      </div>
    );

  return (
    <div className={s.stepBody}>
      <div>
        <h3>{S4.head}</h3>
        <p className={s.help}>{S4.help}</p>
      </div>
      <div className={s.tools4} data-testid="lines-tools">
        <Button onClick={undo} disabled={api.undoLeft === 0} aria-label={S4.undoLabel(api.undoLeft)} title={S4.undoLabel(api.undoLeft)}>
          <Icon name="undo" size={14} />
          {S4.undo}
        </Button>
        {gapKeys.length > 0 && (
          <>
            <Button onClick={autoSplit}>{S4.autoSplit}</Button>
            <span className={s.help}>{S4.gaps(gapKeys.length)}</span>
          </>
        )}
      </div>
      <div className={s.lines}>
        {shown.map((r, k) => {
          const i = from + k;
          const open = sel === r.key || editing === r.key || r.del;
          const pick = () => editing === null && setSel((x) => (x === r.key ? null : r.key));
          return (
            <div key={r.key}>
              {gaps.has(i) && r.chapter === null && (
                <div className={s.gapn}>
                  {S4.gapAfter(gaps.get(i)!)}
                  <button type="button" onClick={() => set((e) => ({ ...e, chap: { ...e.chap, [r.key]: S4.chapNext } }))}>
                    {S4.gapChap}
                  </button>
                </div>
              )}
              {r.chapter !== null && (
                <div className={s.chp}>
                  <b>{S4.chapStart}</b>
                  <input className={s.inp} value={r.chapter} maxLength={LOG_LIMITS.chapter} aria-label={S4.chapTitle} onBlur={api.endGroup} onChange={(ev) => set((e) => ({ ...e, chap: { ...e.chap, [r.key]: ev.target.value } }), `chap:${r.key}`)} />
                  <Button onClick={() => set((e) => ({ ...e, chap: without(e.chap, r.key) }))}>{S4.chapRemove}</Button>
                </div>
              )}
              <div className={s.ln} data-sel={sel === r.key || undefined} data-del={r.del || undefined} data-testid="log-line">
                <button type="button" className={s.no} aria-label={S4.pickLine(r.key + 1)} aria-expanded={open} onClick={pick}>
                  {r.key + 1}
                </button>
                <span className={s.who} style={{ "--c": speakerColor(r.who) } as CSSProperties} onClick={pick}>
                  {r.who || (r.kind === "narr" ? "—" : "")}
                  {r.at ? <small>{stampText(r.at)}</small> : null}
                </span>
                <div className={s.tx} onClick={editing === r.key ? undefined : pick}>
                  {editing === r.key ? (
                    <textarea aria-label={S4.editLabel} value={r.text} maxLength={LOG_LIMITS.text} onBlur={api.endGroup} onChange={(ev) => set((e) => ({ ...e, text: { ...e.text, [r.key]: ev.target.value } }), `text:${r.key}`)} autoFocus />
                  ) : (
                    <span>{r.text || (r.dice ? `${S4.dice} · ${r.dice.skill || r.dice.expr} ${r.dice.value ?? ""}` : r.stat ? `${r.stat.name} ${r.stat.from} → ${r.stat.to}` : r.kind === "sep" ? "✷" : "")}</span>
                  )}
                  {r.merged.length > 0 && (
                    <em>
                      {S4.merged(r.merged.length)}
                      <button
                        type="button"
                        className={s.mini}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          set((e) => {
                            const merge = { ...e.merge };
                            r.merged.forEach((m) => delete merge[m]);
                            return { ...e, merge };
                          });
                        }}
                      >
                        {S4.unmerge}
                      </button>
                    </em>
                  )}
                </div>
                {open && <div className={s.ac}>{actions(r, k)}</div>}
              </div>
            </div>
          );
        })}
      </div>
      {pages > 1 && (
        <div className={s.pager}>
          <Button onClick={() => setPage(Math.max(0, p - 1))} disabled={p === 0} aria-label={S4.prevPage}>
            ‹
          </Button>
          <span>{S4.page(p + 1, pages)}</span>
          <Button onClick={() => setPage(Math.min(pages - 1, p + 1))} disabled={p === pages - 1} aria-label={S4.nextPage}>
            ›
          </Button>
        </div>
      )}
    </div>
  );
}
