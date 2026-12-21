"use client";

/**
 * 제어판 › 게시판의 "고치는 중" 값(F20 ② · 시안 12-3 · D4 8장 저장 규칙).
 *
 * - 고친 값(이름 · 아이콘 · 메뉴 · 바탕화면 · 목록 모양 · 한 쪽 개수 · 목록 글꼴 · 권한 · 바깥 링크 주소 · 메뉴 순서)은 [저장]을 눌러야 홈에 걸려요.
 * - 만들기 · 지우기는 확인 창 뒤 바로(문을 바로 불러요) — 그 게시판의 고친 값은 버려요.
 * - "바뀐 곳" 수: 게시판 · 링크마다 하나 + 메뉴 순서 하나(시안 dirty()와 같은 셈).
 * - 고칠 곳: 이름이 빈 메뉴 · 같은 이름이 두 번 · https로 시작하지 않는 링크 주소 → 저장을 막고 [고칠 곳]이 그 줄로 데려가요.
 * 누가: 게시판 설정 = board.manage · 권한 칸 = board.perm(문이 한 번 더 봐요).
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { board_admin_list, board_icon, board_look, board_order, board_update } from "@/lib/data";
import { readBoardLook, todoBodySize } from "@/lib/data/boardLook";
import { cleanBoardName, cleanLinkUrl, PERM_KEYS, sameBoardName, type BoardPatch } from "@/lib/data/boards";
import type { AdminBoardItem, BoardIcon } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ADMIN_BOARDS as T } from "@/lib/text/adminBoards";

/** body_fs = 투두 / 위시 내용 글씨 크기 — 게시판 꾸밈(look)의 fs라 저장할 때 board_look 문으로 가요(색 · 뒷배경은 저장된 그대로) */
export type BoardEdit = BoardPatch & { icon?: BoardIcon; body_fs?: number };
export type BoardRow = AdminBoardItem & { body_fs: number };
export type BoardTab = "basic" | "list" | "perm";
export type BoardFix = { label: string; boardId: string; tab: BoardTab };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const baseOf = (b: AdminBoardItem): Record<string, unknown> => ({ ...b, icon: b.icon ?? { type: "folder" }, body_fs: todoBodySize(b.look) });

type Api = {
  ready: boolean;
  canManage: boolean;
  canPerm: boolean;
  /** 메뉴 순서대로(고친 값을 씌운 것) */
  list: BoardRow[];
  board(id: string): BoardRow | null;
  set(id: string, patch: BoardEdit): void;
  move(id: string, dir: -1 | 1): void;
  changed: number;
  fixes: BoardFix[];
  save(): Promise<boolean>;
  revert(): void;
  /** 만들기 · 지우기 뒤(바로 일어나서) — 그 줄의 고친 값을 버리고 목록을 새로 받아요 */
  drop(id: string): void;
  reload(): Promise<void>;
};

const Ctx = createContext<Api | null>(null);

export function useBoardDraft(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("useBoardDraft는 BoardDraftProvider 안에서만 써요");
  return v;
}

export function BoardDraftProvider({ children }: { children: ReactNode }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const canManage = isOk(ask("board.manage"));
  const canPerm = isOk(ask("board.perm"));
  const q = useDoor<AdminBoardItem[]>("board_admin_list", [], board_admin_list, canManage);
  const server = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const [edits, setEdits] = useState<Record<string, BoardEdit>>({});
  const [order, setOrder] = useState<string[] | null>(null);

  const merged = useMemo(() => server.map((b) => ({ ...b, body_fs: todoBodySize(b.look), ...(edits[b.id] ?? {}) }) as BoardRow), [server, edits]);
  const list = useMemo(() => {
    if (!order) return merged;
    const by = new Map(merged.map((b) => [b.id, b]));
    const out = order.flatMap((id) => (by.has(id) ? [by.get(id)!] : []));
    for (const b of merged) if (!order.includes(b.id)) out.push(b);
    return out;
  }, [merged, order]);
  const board = useCallback((id: string) => list.find((b) => b.id === id) ?? null, [list]);

  const set = useCallback((id: string, patch: BoardEdit) => setEdits((e) => ({ ...e, [id]: { ...(e[id] ?? {}), ...patch } })), []);
  const move = useCallback(
    (id: string, dir: -1 | 1) => {
      const ids = list.map((b) => b.id);
      const i = ids.indexOf(id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= ids.length) return;
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
      setOrder(ids);
    },
    [list],
  );

  // 바뀐 칸만(서버 값과 같으면 안 셈)
  const diffs = useMemo(() => {
    const out: Record<string, BoardEdit> = {};
    for (const [id, e] of Object.entries(edits)) {
      const row = server.find((b) => b.id === id);
      if (!row) continue;
      const base = baseOf(row);
      const diff: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(e)) if (!same(v, base[k])) diff[k] = v;
      if (Object.keys(diff).length) out[id] = diff as BoardEdit;
    }
    return out;
  }, [edits, server]);
  const orderChanged = !!order && !same(order, server.map((b) => b.id));
  const changed = Object.keys(diffs).length + (orderChanged ? 1 : 0);

  const fixes = useMemo<BoardFix[]>(() => {
    const f: BoardFix[] = [];
    for (const b of list) {
      if (!edits[b.id]) continue;
      if (!cleanBoardName(b.name)) f.push({ label: T.fix.name, boardId: b.id, tab: "basic" });
      else if (list.some((x) => x.id !== b.id && sameBoardName(x.name, b.name))) f.push({ label: T.fix.dup(b.name.trim()), boardId: b.id, tab: "basic" });
      if (b.t === "link" && !cleanLinkUrl(b.url ?? "")) f.push({ label: T.fix.url(b.name.trim() || T.linkKind), boardId: b.id, tab: "basic" });
    }
    return f;
  }, [list, edits]);

  const revert = useCallback(() => {
    setEdits({});
    setOrder(null);
  }, []);

  const drop = useCallback((id: string) => {
    setEdits((e) => {
      const n = { ...e };
      delete n[id];
      return n;
    });
    setOrder((o) => (o ? o.filter((x) => x !== id) : o));
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    if (fixes.length) return false;
    let ok = true;
    for (const [id, diff] of Object.entries(diffs)) {
      const { icon, body_fs, ...rest } = diff;
      const patch: Record<string, unknown> = { ...rest };
      if (!canPerm) for (const k of PERM_KEYS) delete patch[k];
      if (Object.keys(patch).length) {
        const res = await board_update(id, patch);
        if (!res.ok) {
          ok = false;
          break;
        }
      }
      if (icon) {
        const res = await board_icon(id, icon);
        if (!res.ok) {
          ok = false;
          break;
        }
      }
      if (body_fs !== undefined) {
        const res = await board_look(id, { ...readBoardLook(server.find((b) => b.id === id)?.look), fs: body_fs });
        if (!res.ok) {
          ok = false;
          break;
        }
      }
      drop(id);
    }
    if (ok && orderChanged && order) {
      const res = await board_order(order.filter((id) => server.some((b) => b.id === id)));
      if (res.ok) setOrder(null);
      else ok = false;
    }
    await refresh();
    return ok;
  }, [fixes, diffs, canPerm, orderChanged, order, server, refresh, drop]);

  const api = useMemo<Api>(
    () => ({ ready: !canManage || !!q.data, canManage, canPerm, list, board, set, move, changed, fixes, save, revert, drop, reload: refresh }),
    [canManage, q.data, canPerm, list, board, set, move, changed, fixes, save, revert, drop, refresh],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
