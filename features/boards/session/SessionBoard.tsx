"use client";

/**
 * TRPG 세션 카드형 게시판(시안 9-1 PC · 9-2 모바일 · D4 4-7) — 목록 · 정보창 · 등록 / 편집 창이 한 화면이에요.
 *
 * 주소(D4 11장 14번 · lib/routes.ts):
 * - `/b/<게시판>` 목록 · `/b/<게시판>/<세션>` 목록 위에 그 세션의 정보창 · `/b/<게시판>/write` 목록 위에 등록 창 ·
 *   `/b/<게시판>/<세션>/edit` 목록 위에 편집 창(쓴 사람만).
 * - 카드를 누르면 주소만 바꿔요(history.pushState — Next.js가 usePathname을 맞춰 줘요). 목록은 그대로라 상자 · 띠의 자리,
 *   들어오는 움직임이 처음부터 다시 돌지 않아요. 정보창의 세션 번호는 늘 주소에서 읽어요(새로 고쳐도 같은 정보창).
 *
 * 목록(F3 목록 틀): 검색 "시나리오·참여자·태그 검색" · TAG 줄(세션 수 — 태그별 시간은 확인으로 뺌) · RULE 줄 · 정렬(최신순 · 오래된 순 ·
 * 플레이 시간순 · 제목순 — 최신순 · 오래된 순은 처음 플레이한 날) · 쪽 번호 없이 이어서 · [+ 세션](쓸 수 있는 사람) · [편집](고르기 · 선택 삭제).
 * 보기 다섯 가운데 하나는 게시판 값(list_theme — 제어판 F20 · 지금은 /dev/session).
 */

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { DoorGate } from "@/components/common/Gate";
import { PasswordDialog } from "@/components/common/PasswordDialog";
import { Button } from "@/components/common/Button";
import { ListShell } from "@/components/common/list/ListShell";
import { replaceQuery, useListQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { toastAfterNav } from "@/components/common/toast/afterNav";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import { get_post, list_posts, type BoardItem, type ListRow, type PostDetail, type PostItem } from "@/lib/data";
import { boardTargetOf, postTargetOf } from "@/lib/data/targets";
import { readSession } from "@/lib/data/trpg";
import { toViewer, useCan, useDoor, useRefreshDoors, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useDocTitle } from "@/lib/shell/title";
import { useNarrow } from "@/lib/shell/useNarrow";
import { INFO, LIST, SPOIL } from "@/lib/text/session";
import { SessionForm, type FormTarget } from "./SessionForm";
import { SessionInfo } from "./SessionInfo";
import { SessionLinks } from "./SessionLinks";
import { RuleRow, StatLine } from "./SessionHead";
import { useSpoil } from "./spoil";
import { useStill } from "./useStill";
import { Grid } from "./views/Grid";
import { VIEWS } from "./views/registry";
import { sessionView, type SessionCard, type SessionLine } from "./views/types";
import styles from "./session.module.css";

type Route = { at: "list" } | { at: "post"; id: string } | { at: "write"; id: string | null };

export function SessionList({ board }: { board: BoardItem }) {
  return <SessionBoard board={board} route={{ at: "list" }} />;
}
export function SessionPost({ board, postId }: { board: BoardItem; postId: string }) {
  return <SessionBoard board={board} route={{ at: "post", id: postId }} />;
}
export function SessionWrite({ board, postId }: { board: BoardItem; postId: string | null }) {
  return <SessionBoard board={board} route={{ at: "write", id: postId }} />;
}

/** 주소 `/b/<게시판>/<세션>`에서 세션 번호(글쓰기 · 고치기 · 로그 주소는 아님) */
function idFromPath(pathname: string | null, boardId: string): string | null {
  if (!pathname) return null;
  const [b, board, id, ...rest] = pathname.split("/").filter(Boolean);
  if (b !== "b" || !board || !id || rest.length || id === "write") return null;
  try {
    return decodeURIComponent(board) === boardId ? decodeURIComponent(id) : null;
  } catch {
    return null;
  }
}

const search = () => (typeof window === "undefined" ? "" : window.location.search);

export function toCard(row: PostItem, i: number): SessionCard {
  const s = readSession(row.data);
  return {
    id: row.id,
    title: row.title,
    tags: row.tags,
    s,
    min: s.dates.reduce((a, x) => a + x.min, 0),
    first: s.dates[0]?.d ?? row.created_at.slice(0, 10),
    no: String(i + 1).padStart(2, "0"),
    item: row,
  };
}

export function toLines(rows: ListRow[]): SessionLine[] {
  return rows.map((row, i) => ("lock" in row ? { lock: row } : { card: toCard(row, i) }));
}

function SessionBoard({ board, route }: { board: BoardItem; route: Route }) {
  const router = useRouter();
  const pathname = usePathname();
  const ask = useCan();
  const refresh = useRefreshDoors();
  const toast = useToast();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const narrow = useNarrow();
  const still = useStill();
  const spoil = useSpoil();
  const query = useListQuery();
  const rule = useQueryParam("rule");
  const view = sessionView(board.list_theme);
  const View = VIEWS[view];

  const result = useDoor("list_posts", [board.id, query.q, query.tag, query.sort, rule, "all"], () =>
    list_posts(board.id, { q: query.q, tag: query.tag, sort: query.sort, rule, all: true }),
  );
  const r = result.data?.ok ? result.data.data : null;
  const canWrite = isOk(ask("post.create", boardTargetOf(board)));

  // 정보창 — 세션 번호는 주소에서
  const openId = idFromPath(pathname, board.id);
  const pushed = useRef(false);
  useEffect(() => {
    if (!openId) pushed.current = false;
  }, [openId]);
  const info = useDoor<PostDetail>("get_post", [openId], () => get_post(openId!), !!openId);
  // 지우거나 태그를 눌러 목록으로 가는 중 — 방금 지운 세션을 다시 받아 "글을 찾을 수 없어요"가 잠깐 끼어들지 않게(F8 교훈)
  const [leftId, setLeftId] = useState<string | null>(null);
  if (!openId && leftId) setLeftId(null); // 목록 주소가 되면 풀어요(그리는 중에 맞추는 길 — React 문서의 "이전 값으로 상태 맞추기")
  const leaving = !!openId && leftId === openId;
  const post = openId && info.data?.ok && info.data.data.board_id === board.id && info.data.data.kind === "session" ? info.data.data : null;
  useDocTitle(post ? post.title : openId ? null : board.name);

  // 등록 · 편집 창 — 글쓰기 · 고치기 주소로 왔으면 처음부터 열어요
  const [form, setForm] = useState<FormTarget | null>(() => (route.at === "write" ? (route.id ? { mode: "edit", id: route.id } : { mode: "new" }) : null));
  // 글쓰기 · 고치기 주소로 왔는데 쓸 수 없으면 못 들어가는 화면(D4 3-7 · 프로필 쓰기 화면과 같음)
  const [denied, setDenied] = useState<"notfound" | "forbidden" | null>(null);
  const writeDenied = route.at === "write" && route.id === null && form?.mode === "new" && !!viewer.data && !canWrite;

  const open = (id: string) => {
    setLeftId(null);
    const href = `${ROUTES.post(board.id, id)}${search()}`;
    if (openId) window.history.replaceState(null, "", href);
    else {
      window.history.pushState(null, "", href);
      pushed.current = true;
    }
  };
  const close = () => {
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else window.history.replaceState(null, "", `${ROUTES.board(board.id)}${search()}`);
  };
  /** 지우거나 태그를 눌러 목록으로 — 정보창 주소를 목록 주소로 바꿔요(뒤로 가기에 지운 세션이 남지 않게) */
  const toList = (qs = search()) => {
    setLeftId(openId);
    pushed.current = false;
    window.history.replaceState(null, "", `${ROUTES.board(board.id)}${qs}`);
  };
  const pickTag = (t: string) => {
    // 주소를 한 번에 바꿔요(목록 주소 + ?tag=) — 두 번 나눠 바꾸면 Next.js가 앞의 주소로 되돌려 놓아요
    const sp = new URLSearchParams(search());
    sp.set("tag", t);
    sp.delete("page");
    toastAfterNav(INFO.tagOnly(t)); // 주소가 바뀌면 알림이 끝나서 옮긴 다음에 띄워요(F2)
    toList(`?${sp.toString()}`);
  };
  const closeForm = () => {
    setForm(null);
    if (route.at === "write" && /\/(write|edit)\/?$/.test(window.location.pathname)) window.history.replaceState(null, "", `${ROUTES.board(board.id)}${search()}`);
  };
  const saved = (id: string, goLog: boolean, text: string) => {
    setForm(null);
    // 주소가 바뀌면 옮긴 다음에 알림(F2) · 같은 정보창 주소에서 고쳤으면 바로
    if (idFromPath(window.location.pathname, board.id) === id && !goLog) toast.show(text);
    else toastAfterNav(text);
    // 새로 올린 세션이 보이게 거르기를 풀고 정보창을 열어요(시안 9-1)
    replaceQuery({ q: null, tag: null, rule: null });
    void refresh();
    if (goLog) {
      router.push(ROUTES.sessionLogImport(board.id, id));
      return;
    }
    window.history.replaceState(null, "", `${ROUTES.post(board.id, id)}`);
  };

  const lines = useMemo(() => toLines(r?.rows ?? []), [r]);
  const hidden = (c: SessionCard) => spoil.hidden(c.id, c.s.spoiler);
  const canEdit = (c: SessionCard) => isOk(ask("post.edit", postTargetOf(c.item, board)));
  const links = (c: SessionCard, compact = false) => <SessionLinks board={board} card={c} canEdit={canEdit(c)} compact={compact} onAll={() => open(c.id)} />;

  // 못 읽는 · 없는 · 다른 게시판의 세션 번호는 "글을 찾을 수 없어요"(D4 3-7) — 비밀번호 세션은 목록 위에 비밀번호 창
  const fail = openId && info.data && !info.data.ok ? info.data : null;
  const wrongPlace = openId && info.data?.ok && !post;
  const locked = !leaving && fail?.error === "locked" && fail.lock?.lock === "password";
  if (denied || writeDenied) {
    return (
      <main>
        <DoorGate error={writeDenied ? "forbidden" : denied!} next={pathname ?? ROUTES.board(board.id)} />
      </main>
    );
  }
  if (openId && !leaving && ((fail && !locked) || wrongPlace)) {
    return (
      <main>
        <DoorGate error={fail?.error === "forbidden" ? "forbidden" : "notfound"} next={pathname ?? ROUTES.post(board.id, openId)} />
      </main>
    );
  }

  const shownMin = lines.reduce((a, l) => a + ("card" in l ? l.card.min : 0), 0);
  const lockedCount = lines.filter((l) => "lock" in l).length;
  const sum = r?.session;
  const openLine = lines.find((l): l is { card: SessionCard } => "card" in l && l.card.id === openId);
  const openNo = openLine ? openLine.card.no : null;

  return (
    <main className={styles.page} data-testid="session-board" data-view={view}>
      <ListShell
        kind="session"
        boardName={board.name}
        intro={LIST.type}
        query={query}
        result={result.data ? r : null}
        paged={false}
        actions={
          canWrite ? (
            <Button tone="solid" onClick={() => setForm({ mode: "new" })}>
              {LIST.add}
            </Button>
          ) : null
        }
        first={canWrite ? { onClick: () => setForm({ mode: "new" }) } : null}
        canDelete={(row) => isOk(ask("post.trash", postTargetOf(row, board)))}
        onChanged={refresh}
        filtered={!!rule}
        below={
          <>
            <RuleRow rules={sum?.rules ?? []} value={rule} onPick={(v) => replaceQuery({ rule: v || null })} />
            {r && r.rows.length > 0 && <StatLine count={r.total} min={shownMin} tag={query.tag} locked={lockedCount} />}
          </>
        }
      >
        {(rows, sel) => {
          const ls = rows === r?.rows ? lines : toLines(rows);
          const common = { lines: ls, maxMin: sum?.max_min ?? 0, open, close, openId, hidden, narrow, role: me.role, boardId: board.id, onUnlocked: (id: string) => void refresh().then(() => open(id)), links, still };
          // 편집(고르기) 중에는 보기와 상관없이 아카이브 그리드로 — 카드 상자 · 띠 진열은 고르기가 어려워서(F13 · Claude가 정함)
          return sel.editing ? <Grid {...common} sel={sel} /> : <View {...common} />;
        }}
      </ListShell>

      {openId && !leaving && (post || (info.isPending && !fail)) && (
        <SessionInfo
          board={board}
          post={post}
          no={openNo}
          hidden={post ? spoil.hidden(post.id, readSession(post.data).spoiler) : false}
          onSpoil={(hide) => {
            if (!post) return;
            spoil.set(post.id, hide);
            toast.show(hide ? SPOIL.onDone : SPOIL.offDone);
          }}
          narrow={narrow}
          onClose={close}
          onEdit={() => post && setForm({ mode: "edit", id: post.id })}
          onTag={pickTag}
          onDeleted={() => toList()}
          onChanged={() => void refresh()}
          links={post ? <SessionLinks board={board} card={toCard(post, 0)} canEdit={isOk(ask("post.edit", postTargetOf(post, board)))} column /> : null}
          canEdit={post ? isOk(ask("post.edit", postTargetOf(post, board))) : false}
          canTrash={post ? isOk(ask("post.trash", postTargetOf(post, board))) : false}
        />
      )}
      {locked && openId && <PasswordDialog open postId={openId} onClose={() => toList()} onOpened={() => void refresh()} />}
      {form && <SessionForm board={board} target={form} onDenied={route.at === "write" && route.id ? () => setDenied("notfound") : () => setForm(null)} onClose={closeForm} onSaved={saved} usedTags={r?.tags.map((t) => t.name) ?? []} usedRules={sum?.rules.map((x) => x.name) ?? []} />}
    </main>
  );
}
