"use client";

/**
 * 투두 / 위시 위젯의 안(F18 ① · 시안 7-3 · 7-4 · D4 4-6 · 5-4).
 *
 * - 그 게시판을 창 안에 작게 보여줘요. 모양은 **게시판의 목록 모양**을 따라가요(줄노트 · 매거진 목차 · 작업 관리자 · 스프링 체크패드).
 * - 남은 항목이 4줄 높이로 보이고 나머지는 위젯 안에서 스크롤(위젯을 한 번 누른 뒤 — 시안 10-6 · 창 틀의 data-active).
 *   창 폭을 늘리면 보이는 줄도 같은 비율로 늘어 위젯의 가로세로 비율이 그대로예요(처음 폭 260px = 4줄 — F18 ① 확인 6장).
 * - 체크하면 줄이 그어지며 빠지고 게시판의 완료 란으로 가요 → 알림 + [되돌리기](연달아 체크하면 하나로 모여요 — 게시판과 같아요).
 * - 맨 아래 칸에 적고 Enter / [추가] → 태그 없이 들어가요(00 문서 10-5 "위젯에서 추가하면 태그 없이").
 * - 항목을 누르면 게시판에서 그 항목이 펼쳐져요(`/b/<게시판>/<항목>`) · [전체 보기 ›] = 게시판.
 * - 자료는 문이 줘요(view.todo — 그 게시판을 볼 수 있는 사람에게만 · 못 보면 null = 빈 모습 · D7 G6).
 *   넣기 · 체크는 그 게시판에 쓸 수 있는 사람만(can_add · 문이 한 번 더 봐요).
 */

import Link from "@/components/common/Link";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { todo_add, todo_check } from "@/lib/data";
import type { TodoWidgetView } from "@/lib/data/types";
import { ROUTES } from "@/lib/routes";
import { TITLE_MAX, TODO_WIDGET } from "@/lib/config/limits";
import { MODE } from "@/lib/text/todo";
import { TODO_W } from "@/lib/text/widgetF18";
import { KINDS } from "@/lib/widgets/kinds";
import type { WidgetBodyProps } from "../registry";
import { useDrawer } from "../drawer/DrawerProvider";
import styles from "./todo.module.css";
import { stillNow } from "@/lib/shell/motion";

/** 체크한 줄이 빠지는 움직임(시안 7-3 · 줄 긋기 0.35초 + 빠지기 0.45초) — 동작 줄이기 · 모션 끄기면 바로 */
const LEAVE_MS = 750;
const motionOk = () => !stillNow();

const THEMES = ["note", "mag", "os", "pad"] as const;

/**
 * 보이는 줄 수 — 처음 폭에서 TODO_WIDGET.rows줄이고, 위젯 전체 높이가 폭과 같은 비율로 늘도록 맞춰요.
 * extra = 줄 목록 밖(제목 · 넣는 칸 등)의 높이를 "줄 몇 개"로 센 값 — 그 부분은 커지지 않으니 그만큼 줄을 더 넣어요.
 * (처음 높이 = (4 + extra)줄 → 폭이 k배면 (4 + extra)·k줄 높이 = 목록 (4 + extra)·k − extra줄) · 잴 수 없으면 처음 줄 수.
 */
export function todoRows(width: number, extra = 0, cur?: number): number {
  if (!width) return TODO_WIDGET.rows;
  const k = width / KINDS.todo.width;
  const raw = (TODO_WIDGET.rows + extra) * k - extra;
  // 경계에서 줄 수가 왔다 갔다 하지 않게 — 지금 줄 수에서 0.6줄 넘게 벗어날 때만 바꿔요
  const n = cur !== undefined && Math.abs(raw - cur) <= 0.6 ? cur : Math.round(raw);
  return Math.min(TODO_WIDGET.rowsMax, Math.max(TODO_WIDGET.rowsMin, n));
}

export function TodoBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const v: TodoWidgetView | null = w.view?.todo ?? null;
  if (!v) {
    return (
      <div className={styles.empty} data-testid="todo-widget-empty">
        <p>{TODO_W.noBoard}</p>
        {editing && <p className={styles.sub}>{TODO_W.noBoardEdit}</p>}
      </div>
    );
  }
  return <TodoInner key={v.board.id} v={v} name={w.name} mobile={mobile} />;
}

function TodoInner({ v, name, mobile }: { v: TodoWidgetView; name: string; mobile: boolean }) {
  const drawer = useDrawer();
  const toast = useToast();
  const guard = useSaveGuard();
  const M = MODE[v.board.mode];
  const theme = (THEMES as readonly string[]).includes(v.board.theme) ? v.board.theme : "note";
  const layoutName = TODO_W.themes[theme] ?? "";
  const [leaving, setLeaving] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const moved = useRef<string[] | null>(null);
  const wbRef = useRef<HTMLDivElement>(null);
  const lsRef = useRef<HTMLDivElement>(null);
  const [rowsNow, setRowsNow] = useState<number>(TODO_WIDGET.rows);
  // 크기가 바뀔 때마다(그린 뒤) 재요: 한 줄 높이 = 목록 높이 ÷ 그려진 줄 수 · 목록 밖 높이는 줄 수와 상관없이 그대로
  useEffect(() => {
    const wb = wbRef.current;
    const list = lsRef.current;
    if (!wb || !list || typeof ResizeObserver === "undefined") return;
    const read = () => {
      const drawn = Number(wb.dataset.rows) || TODO_WIDGET.rows;
      const b = wb.getBoundingClientRect();
      const l = list.getBoundingClientRect().height;
      if (!b.width || !l) return;
      setRowsNow(todoRows(b.width, Math.max(0, b.height - l) / (l / drawn), drawn));
    };
    const ro = new ResizeObserver(read);
    ro.observe(wb);
    return () => ro.disconnect();
  }, []);
  const total = v.open + v.done;
  const pct = total ? `${Math.round((v.done / total) * 100)}%` : "0%";

  async function check(id: string) {
    if (leaving.includes(id) || !v.can_add) return;
    setLeaving((x) => [...x, id]);
    if (motionOk()) await new Promise((res) => window.setTimeout(res, LEAVE_MS));
    const res = await guard(() => todo_check([id], true));
    setLeaving((x) => x.filter((y) => y !== id));
    if (!res) return;
    if (!res.ok) return toast.show(TODO_W.noBoard);
    const ids = [...(moved.current ?? []), id];
    moved.current = ids;
    toast.show({
      text: ids.length > 1 ? M.movedMany(ids.length) : M.moved,
      onUndo: () => {
        moved.current = null;
        void todo_check(ids, false).then(() => drawer.refresh());
      },
      onExpire: () => {
        if (moved.current === ids) moved.current = null;
      },
    });
    await drawer.refresh();
  }

  async function add() {
    const title = draft.trim();
    if (!title || busy || !v.can_add) return;
    setBusy(true);
    const res = await guard(() => todo_add(v.board.id, { title, tags: [] }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) return toast.show("고칠 곳이 있어요 · 제목과 태그를 확인해 주세요");
    setDraft("");
    await drawer.refresh();
  }
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void add();
    }
  };

  const more = v.open - v.items.length;
  return (
    <div ref={wbRef} className={styles.wb} data-theme={theme} data-mobile={mobile ? "1" : undefined} data-rows={rowsNow} style={{ ["--rows" as string]: String(rowsNow) }} data-testid="todo-widget">
      {theme === "pad" && <div className={styles.holes} aria-hidden="true" />}
      {theme === "mag" && (
        <div className={styles.big}>
          <strong>{String(v.open).padStart(2, "0")}</strong>
          <span>
            {TODO_W.bigLeft(M.listWord)}
            <br />
            {M.doneTab} {v.done}
          </span>
        </div>
      )}
      <div className={styles.hd}>
        <span className={styles.ttl}>{v.board.name}</span>
        <span className={styles.cnt}>{TODO_W.left(v.open)}</span>
        <Link className={styles.all} href={ROUTES.board(v.board.id)}>
          {TODO_W.all}
        </Link>
      </div>
      <div ref={lsRef} className={styles.ls} tabIndex={0} aria-label={TODO_W.rowsAria(name || v.board.name)}>
        {v.items.map((it, i) => (
          <div key={it.id} className={styles.r} data-leave={leaving.includes(it.id) ? "1" : undefined}>
            <button
              type="button"
              className={styles.ck}
              role="checkbox"
              aria-checked={leaving.includes(it.id)}
              aria-label={`${it.title} · ${M.ck}`}
              disabled={!v.can_add}
              onClick={() => void check(it.id)}
            >
              <svg className={styles.cks} viewBox="0 0 24 24" aria-hidden="true">
                <rect className={styles.sq} x="3" y="3" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path className={styles.ci} d="M12 3.2c5 .1 8.9 3.8 8.7 8.9-.2 4.9-4.1 8.7-9 8.6-4.8-.1-8.6-4-8.5-8.8C3.3 7 7 3.4 11.6 3.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                {leaving.includes(it.id) && <path d="M7.5 12.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />}
              </svg>
            </button>
            <span className={styles.no} aria-hidden="true">
              {String(i + 1).padStart(2, "0")}
            </span>
            <Link className={styles.tx} href={ROUTES.post(v.board.id, it.id)}>
              {it.title}
            </Link>
            {it.link && (
              <svg className={styles.lk} width="12" height="12" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M6.5 9.5l3-3M7 4.5l1-1a2.5 2.5 0 0 1 3.5 3.5l-1 1M9 11.5l-1 1A2.5 2.5 0 0 1 4.5 9l1-1" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            )}
            {it.tags[0] && <span className={styles.tg}>#{it.tags[0]}</span>}
            {it.tags.length > 1 && <span className={styles.tg}>+{it.tags.length - 1}</span>}
          </div>
        ))}
        {v.items.length === 0 && <p className={styles.zero}>{TODO_W.zero}</p>}
        {more > 0 && <p className={styles.zero}>{TODO_W.more(more)}</p>}
      </div>
      {v.can_add ? (
        <div className={styles.ad}>
          <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKey} placeholder={TODO_W.addPh[v.board.mode]} aria-label={TODO_W.addAria(layoutName)} maxLength={TITLE_MAX} />
          <button type="button" aria-label={TODO_W.add} onClick={() => void add()} disabled={busy}>
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
              <path d="M7 2v10M2 7h10" stroke="currentColor" strokeWidth="1.6" />
            </svg>
          </button>
        </div>
      ) : (
        <p className={styles.ro}>{TODO_W.readOnly}</p>
      )}
      {theme === "os" && (
        <div className={styles.osst}>
          <span>
            {M.listWord} {v.open}
          </span>
          <span className={styles.bar} aria-hidden="true">
            <b style={{ width: pct }} />
          </span>
          <span>{pct}</span>
        </div>
      )}
    </div>
  );
}
