"use client";

/**
 * 투두 / 위시형(시안 7-1 PC · 7-2 모바일 · D4 4-6) — 한 화면에서 넣기 · 체크 · 펼치기 · 고치기 · 지우기를 다 해요.
 * 주소 `/b/<게시판>`(+ `?view=done` 완료 탭 · `?page ?q ?tag`) · 항목 하나 `/b/<게시판>/<항목>` = 그 항목을 펼친 목록.
 *
 * - 종류(투두 / 위시)와 목록 모양 넷(줄노트 note · 매거진 목차 mag · 작업 관리자 os · 스프링 체크패드 pad)은 게시판 값(제어판 — F20).
 * - 탭 [할 일 N] · [완료 N](위시는 "바라는 것" · "이룬 것") — 숫자는 지금 개수(투두 위젯의 "남은 N"과 같은 숫자).
 * - 맨 위 새 항목 칸(제목 + 태그는 띄어쓰기로 여러 개) → Enter · [추가] → 목록 맨 위. 쓸 수 있는 사람에게만(todo.item).
 * - 체크 → 줄이 그어지고 옆으로 빠지며 "완료로 옮겼어요 · [되돌리기]"(연달아 체크하면 "N개를 완료로 옮겼어요"). 동작 줄이기 · 모션 끄기면 바로.
 * - 공개 범위 칸은 없어요(게시판을 따라감). 넣기 · 체크 · 고치기는 쓸 수 있는 사람이면 남의 항목에도(D2 8장 13번).
 * - 태그 거르기 · 검색 · [편집] · 쪽 번호는 다른 목록과 같아요(D4 3-10). 완료 탭은 쪽 없이 날짜별로.
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { Button } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { Pager } from "@/components/common/list/Pager";
import { SearchBox } from "@/components/common/list/SearchBox";
import { replaceQuery, useListQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import { isOk } from "@/lib/auth/can";
import { get_post, list_posts, post_trash, todo_add, todo_check, trash_restore, type BoardItem, type ListPostsResult, type PostDetail, type PostItem } from "@/lib/data";
import { todoBodySize } from "@/lib/data/boardLook";
import { readTodo, splitTags, type TodoMode } from "@/lib/data/todo";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { dayKey } from "@/lib/text/date";
import { MODE, TODO } from "@/lib/text/todo";
import { TodoDone } from "./TodoDone";
import { TodoItem } from "./TodoItem";
import styles from "./todo.module.css";
import { stillNow } from "@/lib/shell/motion";

const THEMES = ["note", "mag", "os", "pad"] as const;
type Theme = (typeof THEMES)[number];

/** 체크한 줄이 빠지는 움직임의 길이(시안 7-1 · 0.82초) — 동작 줄이기 · 모션 끄기면 바로 */
const LEAVE_MS = 820;
const motionOk = () => !stillNow();

const isItem = (r: ListPostsResult["rows"][number]): r is PostItem => !("lock" in r);

/** 항목 하나의 주소 — 그 항목을 펼친 목록(위젯 · 알림이 가리킬 때) */
export function TodoItemPlace({ board, postId }: { board: BoardItem; postId: string }) {
  const pathname = usePathname();
  const q = useDoor<PostDetail>("get_post", [postId], () => get_post(postId));
  if (!q.data) return null;
  const p = q.data.ok && q.data.data.board_id === board.id && q.data.data.kind === "todo" ? q.data.data : null;
  if (!p) {
    return (
      <main>
        <DoorGate error={!q.data.ok && q.data.error === "forbidden" ? "forbidden" : "notfound"} next={pathname ?? ROUTES.post(board.id, postId)} />
      </main>
    );
  }
  return <TodoBoard board={board} focus={p} />;
}

/** 글쓰기 주소로 오면 목록으로(투두는 맨 위 칸에서 넣어요) */
export function TodoWritePlace({ board }: { board: BoardItem; postId: string | null }) {
  const router = useRouter();
  useEffect(() => {
    router.replace(ROUTES.board(board.id));
  }, [router, board.id]);
  return null;
}

export function TodoBoard({ board, focus = null }: { board: BoardItem; focus?: PostItem | null }) {
  const router = useRouter();
  const ask = useCan();
  const del = useDelete();
  const toast = useToast();
  const guard = useSaveGuard();
  const refresh = useRefreshDoors();
  const narrow = useNarrow();
  useDocTitle(board.name);
  const query = useListQuery();
  const viewParam = useQueryParam("view");
  const focusDone = focus ? readTodo(focus.data).done : false;
  const view: "list" | "done" = viewParam === "done" || (viewParam === "" && focusDone) ? "done" : "list";
  const device = narrow ? "mobile" : "pc";
  const result = useDoor("list_posts", [board.id, "todo", view, query.page, query.q, query.tag, device], () =>
    list_posts(board.id, { todo: view === "done" ? "done" : "open", page: query.page, q: query.q, tag: query.tag, device }),
  );
  const r = result.data?.ok ? result.data.data : null;
  const mode: TodoMode = board.todo_mode === "wish" ? "wish" : "todo";
  const M = MODE[mode];
  const theme: Theme = (THEMES as readonly string[]).includes(board.list_theme ?? "") ? (board.list_theme as Theme) : "note";
  const bt = boardTargetOf(board);
  const canAdd = isOk(ask("todo.item", bt));
  const tagShow = narrow ? 1 : 2;
  const bodyPx = todoBodySize(board.look); // 제어판 › 게시판 › 목록 모양에서 정해요

  const [open, setOpen] = useState<string | null>(focus?.id ?? null);
  const [leaving, setLeaving] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [newTag, setNewTag] = useState("");
  const [busy, setBusy] = useState(false);
  const moved = useRef<string[] | null>(null);

  // 문이 쪽을 줄였으면(끝까지 지움 · 거르기) 주소도 맞춰요
  useEffect(() => {
    if (r && view === "list" && r.page !== query.page) query.set({ page: r.page });
  }, [r, view, query]);

  const rowsAll = (r?.rows ?? []).filter(isItem);
  const rows = focus && !rowsAll.some((x) => x.id === focus.id) && readTodo(focus.data).done === (view === "done") && !query.q && !query.tag ? [focus, ...rowsAll] : rowsAll;
  const rights = (p: PostItem) => {
    const t = postTargetOf(p, board);
    return { edit: isOk(ask("post.edit", t)), del: isOk(ask("post.trash", t)) };
  };
  const pickable = rows.filter((p) => rights(p).del);
  const counts = r?.counts ?? { open: 0, done: 0 };
  const pct = Math.round((counts.done / Math.max(1, counts.open + counts.done)) * 100);

  function setView(v: "list" | "done") {
    setOpen(null);
    setSel([]);
    replaceQuery({ view: v === "done" ? "done" : null, page: null });
    if (focus) router.replace(`${ROUTES.board(board.id)}${v === "done" ? "?view=done" : ""}`);
  }

  async function add() {
    const title = draft.trim();
    if (!title || busy) return;
    let tags = splitTags(newTag);
    if (!tags.length && query.tag) tags = [query.tag];
    setBusy(true);
    const res = await guard(() => todo_add(board.id, { title, tags }));
    setBusy(false);
    if (!res) return;
    if (!res.ok) return toast.show(res.error === "invalid" ? "고칠 곳이 있어요 · 제목과 태그를 확인해 주세요" : "넣지 못했어요 · 다시 해 주세요");
    setDraft("");
    setNewTag("");
    query.set({ q: "", page: 1 });
    await refresh();
  }
  const onAddKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void add();
    }
  };

  async function check(p: PostItem) {
    if (leaving.includes(p.id)) return;
    setLeaving((x) => [...x, p.id]);
    if (motionOk()) await new Promise((res) => window.setTimeout(res, LEAVE_MS));
    const res = await guard(() => todo_check([p.id], true));
    setLeaving((x) => x.filter((id) => id !== p.id));
    if (!res) return;
    if (!res.ok) return toast.show("옮기지 못했어요 · 다시 해 주세요");
    if (open === p.id) setOpen(null);
    const ids = [...(moved.current ?? []), p.id];
    moved.current = ids;
    toast.show({
      text: ids.length > 1 ? M.movedMany(ids.length) : M.moved,
      onUndo: () => {
        moved.current = null;
        void todo_check(ids, false).then(() => refresh());
      },
      onExpire: () => {
        if (moved.current === ids) moved.current = null;
      },
    });
    await refresh();
  }
  async function uncheck(p: PostItem) {
    const res = await guard(() => todo_check([p.id], false));
    if (!res) return;
    if (!res.ok) return toast.show("옮기지 못했어요 · 다시 해 주세요");
    toast.show(M.back);
    await refresh();
  }

  function askDelete(ids: string[], anchor: HTMLElement | null) {
    del.ask({
      kind: "trash",
      anchor,
      verb: "삭제",
      lines: [ids.length === 1 ? TODO.askOne : TODO.askMany(ids.length)],
      count: ids.length,
      unit: "개",
      run: () => post_trash(ids),
      restore: () => trash_restore(ids),
      after: () => {
        setSel([]);
        void refresh();
      },
    });
  }

  const pick = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const showEdit = editing || pickable.length > 0;
  const tags = r?.tags ?? [];
  const filtering = !!(query.q.trim() || query.tag);
  const ym = dayKey(new Date().toISOString()).split("-");

  const emptyMsg = query.q.trim() ? TODO.emptyQ(query.q.trim()) : query.tag ? TODO.emptyTag : TODO.emptyAll;
  const start = r ? (r.page - 1) * r.per : 0;

  return (
    <main className={styles.page} style={{ "--todo-fs": `${bodyPx}px` } as CSSProperties} data-testid="todo-board" data-mode={mode}>
      <div className={styles.tw} data-theme={theme} data-editing={editing ? "1" : "0"}>
        {theme === "pad" && <div className={styles.holes} aria-hidden="true" />}
        <div className={styles.osin}>
          <div className={styles.twh}>
            {theme === "mag" && (
              <div className={styles.kick}>
                <span>{`${M.kick} · VOL. ${Number(ym[1])}`}</span>
                <span>{`${ym[0]}. ${ym[1]}`}</span>
              </div>
            )}
            <h1>{board.name}</h1>
          </div>

          <div className={styles.tools}>
            <div className={styles.tabs} role="tablist" aria-label={board.name}>
              <button type="button" role="tab" className={styles.vt} aria-selected={view === "list"} onClick={() => setView("list")}>
                {M.listWord}
                <small>{counts.open}</small>
              </button>
              <button type="button" role="tab" className={styles.vt} aria-selected={view === "done"} onClick={() => setView("done")}>
                {M.doneTab}
                <small>{counts.done}</small>
              </button>
            </div>
            <span className={styles.grow} />
            <div className={styles.srch}>
              <SearchBox value={query.q} onChange={(q) => query.set({ q })} label={TODO.searchLabel} placeholder={TODO.search} />
            </div>
            {showEdit && (
              <button
                type="button"
                className={styles.lnk}
                aria-pressed={editing}
                onClick={() => {
                  setEditing((x) => !x);
                  setSel([]);
                }}
              >
                {editing ? TODO.editWord.off : TODO.editWord.on}
              </button>
            )}
          </div>

          {editing && (
            <div className={styles.selb} role="region" aria-label="고르기" data-testid="todo-select">
              <span aria-live="polite">{TODO.selHint(sel.length)}</span>
              <span className={styles.grow} />
              <Button disabled={sel.length === 0} onClick={() => askDelete(sel, null)}>
                {TODO.selDelete}
              </Button>
              <Button
                onClick={() => {
                  setEditing(false);
                  setSel([]);
                }}
              >
                {TODO.selDone}
              </Button>
            </div>
          )}

          <div className={styles.tfr} role="group" aria-label="태그로 거르기">
            <button type="button" className={styles.tf} data-small="ok" aria-pressed={query.tag === ""} onClick={() => query.set({ tag: "" })}>
              {TODO.all}
            </button>
            {tags.map((t) => (
              <button key={t.name} type="button" className={styles.tf} data-small="ok" aria-pressed={query.tag === t.name} onClick={() => query.set({ tag: t.name })}>
                #{t.name}
              </button>
            ))}
            {query.tag && !tags.some((t) => t.name === query.tag) && (
              <button type="button" className={styles.tf} data-small="ok" aria-pressed="true" onClick={() => query.set({ tag: "" })}>
                #{query.tag}
              </button>
            )}
          </div>

          {view === "list" ? (
            <>
              {canAdd ? (
                <div className={styles.add} data-testid="todo-add">
                  <Icon name="plus" size={14} />
                  <input value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onAddKey} placeholder={M.addPh} aria-label={TODO.addLabel} />
                  <label className={styles.tgin}>
                    <span aria-hidden="true">#</span>
                    <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={onAddKey} placeholder={query.tag || TODO.tagPh} aria-label={TODO.tagLabel} />
                  </label>
                  <Button tone="solid" onClick={() => void add()} disabled={!draft.trim() || busy}>
                    {TODO.add}
                  </Button>
                </div>
              ) : (
                <p className={styles.readOnly}>{TODO.readOnly}</p>
              )}
              {!r ? (
                <p className={styles.empty} role="status">
                  불러오는 중…
                </p>
              ) : rows.length === 0 ? (
                <p className={styles.empty}>{filtering ? emptyMsg : TODO.emptyAll}</p>
              ) : (
                <div className={styles.list} data-testid="todo-list">
                  {rows.map((p, i) => {
                    const ri = rights(p);
                    return (
                      <TodoItem
                        key={p.id}
                        item={p}
                        no={start + i + 1}
                        open={open === p.id}
                        onFlip={() => setOpen((x) => (x === p.id ? null : p.id))}
                        leaving={leaving.includes(p.id)}
                        checkLabel={`${p.title} · ${M.ck}`}
                        onCheck={() => void check(p)}
                        editing={editing}
                        picked={sel.includes(p.id)}
                        canPick={ri.del}
                        onPick={() => pick(p.id)}
                        canEdit={ri.edit}
                        canDel={ri.del}
                        onDelete={(el) => askDelete([p.id], el)}
                        tagShow={tagShow}
                      />
                    );
                  })}
                </div>
              )}
              {r && rows.length > 0 && (
                <>
                  <Pager page={r.page} pages={r.pages} onGo={(page) => query.set({ page })} />
                  <p className={[styles.hint, styles.per].join(" ")}>{TODO.per(r.per)}</p>
                </>
              )}
            </>
          ) : (
            <>
              <p className={styles.hint}>{M.doneHint}</p>
              {!r ? (
                <p className={styles.empty} role="status">
                  불러오는 중…
                </p>
              ) : rows.length === 0 ? (
                <p className={styles.empty}>{filtering ? emptyMsg : M.emptyDone}</p>
              ) : (
                <TodoDone
                  rows={rows}
                  editing={editing}
                  isPicked={(id) => sel.includes(id)}
                  canPick={(p) => rights(p).del}
                  onPick={pick}
                  canEdit={(p) => rights(p).edit}
                  canDel={(p) => rights(p).del}
                  onUncheck={(p) => void uncheck(p)}
                  onDelete={(p, el) => askDelete([p.id], el)}
                  tagShow={tagShow}
                />
              )}
            </>
          )}
        </div>
        {theme === "os" && (
          <div className={styles.osst} data-testid="todo-status">
            <span>{`${M.listWord} ${counts.open}`}</span>
            <span>{`${M.doneTab} ${counts.done}`}</span>
            <span className={styles.bar} aria-hidden="true">
              <b style={{ width: `${pct}%` }} />
            </span>
            <span>{TODO.progress(pct)}</span>
          </div>
        )}
      </div>
    </main>
  );
}
