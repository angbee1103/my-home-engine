"use client";

/**
 * 위젯 서랍의 손잡이(F16 · D4 5-3 · 시안 8-27 · 8-28) — 맨 바깥 틀에 하나라서 메뉴줄 · 홈 · 모바일 탭이 같이 써요.
 *
 * - 서랍은 주인 · "테마 · 꾸미기"를 맡은 공동 작성자만 열어요(문이 준 manage + can "widget.manage" 둘 다 — 문이 또 봐요).
 * - 서랍을 연 동안이 "배치 편집 중"이에요. 옮기기 · 크기 · 꺼내기 · 넣어 두기 · 모바일 홈은 **배치 초안**에만 적고,
 *   닫을 때 바뀐 게 있으면 [저장] / [원래대로] / [계속 편집]을 물어요(D4 2장 약속 8). 저장하면 지난 배치에 하나 쌓여요.
 * - 새 위젯 · 복제 · 다른 테마에서 가져오기 · 이름 · 레이아웃 · 색 · 지우기는 누르는 때 바로 문으로(새것은 넣어 둔 채 만들고 초안에서 꺼냄 —
 *   [원래대로]를 눌러도 만든 위젯이 사라지지 않고 서랍에 남아요).
 * - 보는 사람이 바뀌면 모두 처음으로(X1-80과 같은 생각).
 * - 편집하는 동안 테마가 바뀌면(테마 위젯 · 테마 ▾ · [보기] · 새 테마) 바뀐 게 있든 없든 **늘 같은 줄**로 물어요(확인 23-F18 7장):
 *   [저장] = 하던 테마의 배치를 저장하고 편집 끝(바꾼 테마 그대로) · [원래대로] = 테마 바꾸기를 되돌려(대표도) 하던 편집으로 ·
 *   [계속 편집] = 하던 테마의 배치를 저장하고 바뀐 테마의 서랍을 펼쳐요. 메뉴줄 [위젯 서랍]을 눌러도 이 줄이 나와요.
 */

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { list_widgets, theme_set_main, widget_copy, widget_create, widget_layout_save, widget_trash, trash_restore } from "@/lib/data";
import { subscribeSession } from "@/lib/data/session";
import type { WidgetItem, WidgetPlace, WidgetsResult } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { DRAWER, WIN } from "@/lib/text/widgets";
import { KINDS } from "@/lib/widgets/kinds";
import { findSpot, mergePlaces, moveMobile, patchPlace, placesOf, resizePlace, samePlaces, tidy, topZ, withPlaces } from "@/lib/widgets/layout";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useTheme } from "@/components/shell/ThemeProvider";
import { setThemeView } from "@/lib/shell/themeView";
import { stickerBus } from "../stickers/stickerBus";
import { widgetView } from "../viewState";
import { DRAWER_UNDO, THEME_WIDGETS_MAX } from "@/lib/config/limits";

export type DrawerTab = "out" | "stash" | "new" | "mobile";
/** 설정 탭 — 내용 탭이 여럿인 종류(캘린더: 일정 · 보기 · 스티커 · 사진)는 `x:<열쇠>` */
export type CfgTab = "ly" | "content" | "color" | "text" | `x:${string}`;
/** 서랍의 모습: open = 펼침 · mini = 접음(편집은 계속) · ask = 닫으려는데 바뀐 게 있음 · 편집 중에 테마가 바뀜 · null = 편집 아님 */
export type DrawerMode = "open" | "mini" | "ask" | null;

type Ghost = { id: string; name: string; x: number; y: number; over: boolean };

export type DrawerApi = {
  /** 지금 테마의 위젯(서랍을 연 동안은 초안의 자리로) */
  widgets: WidgetItem[];
  ready: boolean;
  /** 서랍을 열 수 있는 사람인가 */
  manage: boolean;
  themeId: string | null;
  mode: DrawerMode;
  editing: boolean;
  dirty: boolean;
  tab: DrawerTab;
  setTab(t: DrawerTab): void;
  cfgId: string | null;
  cfgTab: CfgTab;
  openCfg(id: string, tab?: CfgTab): void;
  setCfgTab(t: CfgTab): void;
  closeCfg(): void;
  /** 끌기 동안 서랍이 옆으로 비켜요 */
  peek: boolean;
  setPeek(v: boolean): void;
  ghost: Ghost | null;
  setGhost(g: Ghost | null): void;
  canUndo: boolean;
  /** 아이콘 꾸미기(서랍을 연 동안 · 모바일은 위젯 탭에서) */
  iconMode: boolean;
  setIconMode(v: boolean): void;

  open(): void;
  requestClose(): void;
  /** 편집 중에 테마가 바뀌어 묻는 중이면 그 내용(하던 테마 · 바뀐 테마 이름) — 아니면 null */
  switched: { from: string; to: string } | null;
  fold(): void;
  unfold(): void;
  save(): Promise<void>;
  revert(): void;
  keep(): void;

  move(id: string, x: number, y: number, record?: boolean): void;
  resize(id: string, w: number, record?: boolean): void;
  front(id: string): void;
  /** 한 동작 되돌리기에 쌓기(끌기 시작 때 한 번) */
  mark(): void;
  takeOut(id: string, at?: { x: number; y: number }): void;
  stash(id: string): void;
  stashAll(): void;
  tidyUp(): void;
  setMobile(id: string, on: boolean): void;
  moveMobile(id: string, dir: -1 | 1): void;
  undo(): void;
  restoreHistory(items: WidgetPlace[], when: string): void;
  create(kind: WidgetItem["kind"], layout: string): Promise<void>;
  copy(id: string, fromOther?: boolean): Promise<void>;
  trash(id: string, anchor?: HTMLElement | null): void;
  find(id: string): void;
  refresh(): Promise<void>;
};

const Ctx = createContext<DrawerApi | null>(null);

export function useDrawer(): DrawerApi {
  const v = useContext(Ctx);
  if (!v) throw new Error("useDrawer는 DrawerProvider 안에서만 써요");
  return v;
}

/** 바탕화면의 폭(px) · 그려진 위젯 높이 — 빈자리 찾기 · 줄 맞추기가 씀 */
function deskWidth(): number {
  if (typeof document === "undefined") return 1200;
  const el = document.querySelector<HTMLElement>("[data-desk]");
  return el?.clientWidth || window.innerWidth;
}
function heights(): Map<string, number> {
  const m = new Map<string, number>();
  if (typeof document === "undefined") return m;
  document.querySelectorAll<HTMLElement>("[data-widget-id]").forEach((el) => m.set(el.dataset.widgetId!, el.offsetHeight));
  return m;
}

const UNDO_MAX = DRAWER_UNDO;

export function DrawerProvider({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const themeId = theme.current?.id ?? null;
  const q = useDoor<WidgetsResult>("list_widgets", [themeId], () => list_widgets(themeId), !!themeId);
  const ask = useCan();
  const refreshDoors = useRefreshDoors();
  const toast = useToast();
  const del = useDelete();
  const router = useRouter();
  const pathname = usePathname();

  const res = q.data?.ok ? q.data.data : null;
  const server = useMemo(() => (res && res.theme_id === themeId ? res.widgets : []), [res, themeId]);
  const canManage = isOk(ask("widget.manage"));
  const manage = !!res?.manage && canManage;

  const [mode, setMode] = useState<DrawerMode>(null);
  const [draftTheme, setDraftTheme] = useState<string | null>(null);
  const [base, setBase] = useState<WidgetPlace[]>([]);
  const [draft, setDraftState] = useState<WidgetPlace[] | null>(null);
  const draftRef = useRef<WidgetPlace[] | null>(null);
  const setDraft = useCallback((next: WidgetPlace[] | null) => {
    draftRef.current = next;
    setDraftState(next);
  }, []);
  const [undoStack, setUndo] = useState<WidgetPlace[][]>([]);
  const [tab, setTab] = useState<DrawerTab>("out");
  const [cfgId, setCfgId] = useState<string | null>(null);
  const [cfgTab, setCfgTab] = useState<CfgTab>("ly");
  const [peek, setPeek] = useState(false);
  const [ghost, setGhost] = useState<Ghost | null>(null);
  const [iconMode, setIconMode] = useState(false);
  const pendingOpen = useRef(false);
  /** 편집 중에 테마가 바뀜 — from = 하던 테마 · prevMain = 그때의 대표 · prevView = 그때 내 화면에서만 보던 테마(없으면 null) */
  const [switched, setSwitched] = useState<{ from: string; prevMain: string; prevView: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const editing = mode !== null && draft !== null && draftTheme === themeId;
  const dirty = draft !== null && !samePlaces(draft, base);

  // 보는 사람이 바뀌면 처음으로
  useEffect(
    () =>
      subscribeSession(() => {
        setMode(null);
        setDraft(null);
        setBase([]);
        setUndo([]);
        setCfgId(null);
        setIconMode(false);
        setGhost(null);
        setPeek(false);
        setSwitched(null);
      }),
    [setDraft],
  );

  // 아래 셋은 그리는 동안 바로 맞춰요(효과로 하면 한 번 더 그려져요 — React "props가 바뀔 때 state 맞추기")
  // ① 서버의 위젯 목록이 바뀌면(새 위젯 · 지움 · 복제) 초안 · 처음 배치를 맞춰요
  const [seenServer, setSeenServer] = useState(server);
  if (seenServer !== server) {
    setSeenServer(server);
    if (draft !== null && draftTheme === themeId && res) {
      const nextDraft = mergePlaces(draft, server);
      const nextBase = mergePlaces(base, server);
      if (!samePlaces(nextDraft, draft) || nextDraft.length !== draft.length) setDraftState(nextDraft);
      if (!samePlaces(nextBase, base) || nextBase.length !== base.length) setBase(nextBase);
    }
  }

  // ② 서랍을 연 채(접음 · 묻는 중 포함) 테마가 바뀌면 바뀐 게 있든 없든 같은 줄로 물어요(확인 7장 — 맨 위 설명).
  //    바뀌기 전의 대표 · 보던 테마를 같이 적어 둬요([원래대로]가 되돌리게). 묻는 동안 또 바뀌면 처음 것을 그대로 둬요.
  const [seenTheme, setSeenTheme] = useState(themeId);
  const [seenMain, setSeenMain] = useState(theme.mainId);
  if (seenTheme !== themeId || seenMain !== theme.mainId) {
    setSeenTheme(themeId);
    setSeenMain(theme.mainId);
    if (seenTheme !== themeId && draft !== null && draftTheme !== null && draftTheme !== themeId && mode !== null && !switched && !busy) {
      setSwitched({ from: draftTheme, prevMain: seenMain, prevView: seenTheme !== seenMain ? seenTheme : null });
      setMode("ask");
      setCfgId(null);
    }
  }
  const [reopen, setReopen] = useState(false);

  // ③ 권한이 없어지면(맡기기를 끔 · 다른 사람) 바로 닫아요(테마를 바꾸는 동안 목록이 잠깐 비는 것과는 따로)
  if (!canManage && (mode !== null || iconMode)) {
    setMode(null);
    setDraftState(null);
    setCfgId(null);
    setIconMode(false);
  }

  // 그리는 동안 바꾼 초안을 손잡이(ref)에도
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // 바뀐 게 있는 채 창을 닫으려 하면 브라우저가 한 번 물어요
  useEffect(() => {
    if (!dirty) return;
    const fn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", fn);
    return () => window.removeEventListener("beforeunload", fn);
  }, [dirty]);

  const begin = useCallback(() => {
    if (!themeId || !res || res.theme_id !== themeId) return false;
    const p = placesOf(server);
    widgetView.clearLocal(); // 서랍은 원래 배치를 고치는 곳 — 내 화면에서만 옮긴 것은 비워요
    stickerBus.clearLocal(); // 붙인 스티커도 같아요(F19)
    setBase(p);
    setDraft(p);
    setDraftTheme(themeId);
    setUndo([]);
    setMode("open");
    return true;
  }, [themeId, res, server, setDraft]);

  useEffect(() => {
    if (reopen) {
      pendingOpen.current = true;
      setReopen(false); // eslint-disable-line react-hooks/set-state-in-effect -- 한 번만 쓰는 깃발
    }
    if (pendingOpen.current && res && res.theme_id === themeId && manage && pathname === ROUTES.home) {
      pendingOpen.current = false;
      begin();
    }
  }, [reopen, res, themeId, manage, pathname, begin]);

  const open = useCallback(() => {
    if (!manage) return;
    // 편집 중에 테마가 바뀌어 묻는 중이면 그 줄을 다시 보여 줘요(먹통 없음 — 확인 7장)
    if (switched) {
      setMode("ask");
      return;
    }
    if (mode === "mini" || mode === "ask") {
      setMode("open");
      return;
    }
    if (mode === "open") return;
    if (pathname !== ROUTES.home) {
      pendingOpen.current = true;
      router.push(ROUTES.home);
      return;
    }
    begin();
  }, [manage, mode, switched, pathname, router, begin]);

  const end = useCallback(() => {
    widgetView.clearLocal();
    stickerBus.clearLocal();
    setMode(null);
    setDraft(null);
    setDraftTheme(null);
    setUndo([]);
    setCfgId(null);
    setPeek(false);
    setGhost(null);
    setIconMode(false);
    setSwitched(null);
  }, [setDraft]);

  const requestClose = useCallback(() => {
    if (dirty) {
      setMode("ask");
      setCfgId(null);
    } else end();
  }, [dirty, end]);

  /** 하던 테마의 초안을 저장(바뀐 게 없으면 저장할 것 없음 = 성공) */
  const saveDraft = useCallback(async (): Promise<boolean> => {
    // 하던 테마를 그사이 지웠으면(설정 › 테마) 저장할 곳이 없어요
    if (!draft || !draftTheme || !dirty || !theme.themes.some((t) => t.id === draftTheme)) return true;
    const r = await widget_layout_save(draftTheme, draft).catch(() => null);
    if (!r || !r.ok) {
      toast.show(DRAWER.saveFailed);
      return false;
    }
    await refreshDoors();
    return true;
  }, [draft, draftTheme, dirty, theme.themes, refreshDoors, toast]);

  const save = useCallback(async () => {
    const had = dirty;
    if (!(await saveDraft())) return;
    end();
    toast.show(had ? DRAWER.savedLayout : DRAWER.ended);
  }, [dirty, saveDraft, end, toast]);

  const revert = useCallback(async () => {
    if (!switched) {
      end();
      toast.show(DRAWER.reverted);
      return;
    }
    // 편집 중에 테마가 바뀐 때의 [원래대로] = 테마 바꾸기를 되돌리고(대표도) 하던 편집으로(초안은 그대로)
    setBusy(true);
    const sw = switched;
    if (theme.mainId !== sw.prevMain && theme.canManage) {
      const r = await theme_set_main(sw.prevMain).catch(() => null);
      if (!r || !r.ok) {
        setBusy(false);
        toast.show(DRAWER.saveFailed);
        return;
      }
      await refreshDoors();
    }
    setThemeView(sw.prevView);
    setSwitched(null);
    setBusy(false);
    setMode("open");
    toast.show(DRAWER.switchBack(theme.themes.find((t) => t.id === sw.from)?.name ?? ""));
  }, [switched, end, toast, theme.mainId, theme.canManage, theme.themes, refreshDoors]);

  // [계속 편집] — 닫으려다 물은 때는 그대로 이어서 · 테마가 바뀐 때는 하던 테마의 배치를 저장하고 바뀐 테마의 서랍을 펼쳐요
  const keep = useCallback(async () => {
    if (!switched) {
      setMode("open");
      return;
    }
    const had = dirty;
    const fromName = theme.themes.find((t) => t.id === switched.from)?.name ?? "";
    setBusy(true);
    const ok = await saveDraft();
    setBusy(false);
    if (!ok) return;
    setSwitched(null);
    setDraft(null);
    setDraftTheme(null);
    setUndo([]);
    setMode(null);
    setReopen(true);
    if (had) toast.show(DRAWER.switchSaved(fromName));
  }, [switched, dirty, theme.themes, saveDraft, setDraft, toast]);

  /** 초안 고치기 — record면 한 동작 되돌리기에 쌓아요 */
  const change = useCallback(
    (fn: (d: WidgetPlace[]) => WidgetPlace[], record = true) => {
      const cur = draftRef.current;
      if (!cur) return;
      const next = fn(cur);
      if (next === cur) return;
      if (record) setUndo((u) => [...u.slice(-UNDO_MAX + 1), cur]);
      setDraft(next);
    },
    [setDraft],
  );

  /** 끌기 시작 때 한 번 — 지금 모습을 되돌리기에 쌓아요(끌기 동안의 움직임은 쌓지 않음) */
  const mark = useCallback(() => {
    const cur = draftRef.current;
    if (cur) setUndo((u) => [...u.slice(-UNDO_MAX + 1), cur]);
  }, []);

  const items = useMemo(() => withPlaces(server, editing ? draft : null), [server, editing, draft]);
  const nameOf = useCallback((id: string) => server.find((w) => w.id === id)?.name ?? WIN.noName, [server]);
  const kindOf = useCallback((id: string) => server.find((w) => w.id === id)?.kind, [server]);

  const spotFor = useCallback(
    (cur: WidgetPlace[], id: string) => {
      const hs = heights();
      const outs = cur.filter((p) => p.out && p.id !== id).map((p) => ({ x: p.x, y: p.y, w: p.w, h: hs.get(p.id) ?? 160 }));
      const me = cur.find((p) => p.id === id);
      return findSpot(outs, me?.w ?? 260, deskWidth());
    },
    [],
  );

  const takeOut = useCallback(
    (id: string, at?: { x: number; y: number }) => {
      change((cur) => {
        const me = cur.find((p) => p.id === id);
        if (!me) return cur;
        // 원래 자리(한 번도 놓인 적 없는 새 위젯은 빈자리) · 끌어다 놓았으면 놓은 자리
        const spot = at ?? (me.x === 0 && me.y === 0 ? spotFor(cur, id) : { x: me.x, y: me.y });
        return patchPlace(cur, id, { out: true, x: Math.max(0, Math.round(spot.x)), y: Math.max(0, Math.round(spot.y)), z: topZ(cur) });
      });
      toast.show(at ? DRAWER.placed(nameOf(id)) : DRAWER.takenOut(nameOf(id)));
      widgetView.flash(id);
    },
    [change, spotFor, toast, nameOf],
  );

  const stash = useCallback(
    (id: string) => {
      change((cur) => patchPlace(cur, id, { out: false }));
      if (cfgId === id) setCfgId(null);
      toast.show(WIN.stashed(nameOf(id)));
    },
    [change, cfgId, nameOf, toast],
  );

  const create = useCallback(
    async (kind: WidgetItem["kind"], layout: string) => {
      if (!themeId) return;
      const r = await widget_create(themeId, { kind, layout }).catch(() => null);
      if (!r || !r.ok) {
        toast.show(r && r.error === "blocked" ? DRAWER.full(THEME_WIDGETS_MAX) : DRAWER.saveFailed);
        return;
      }
      const w = r.data;
      await refreshDoors();
      // 새 위젯은 넣어 둔 채 만들어졌어요 — 초안에서 빈자리로 꺼내요
      const row: WidgetPlace = { id: w.id, out: false, x: 0, y: 0, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord };
      change((cur) => {
        const has = cur.some((p) => p.id === w.id) ? cur : [...cur, row];
        const spot = spotFor(has, w.id);
        return patchPlace(has, w.id, { out: true, x: spot.x, y: spot.y, z: topZ(has) });
      });
      setBase((b) => (b.some((p) => p.id === w.id) ? b : [...b, { id: w.id, out: false, x: 0, y: 0, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord }]));
      widgetView.flash(w.id);
      toast.show(DRAWER.created(w.name));
    },
    [themeId, refreshDoors, spotFor, toast, change],
  );

  const copy = useCallback(
    async (id: string, fromOther = false) => {
      if (!themeId) return;
      const r = await widget_copy(id, themeId).catch(() => null);
      if (!r || !r.ok) {
        toast.show(r && r.error === "blocked" ? DRAWER.full(THEME_WIDGETS_MAX) : DRAWER.saveFailed);
        return;
      }
      const w = r.data;
      await refreshDoors();
      const src = fromOther ? null : draftRef.current?.find((p) => p.id === id);
      const row: WidgetPlace = { id: w.id, out: false, x: 0, y: 0, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord };
      change((cur) => {
        const has = cur.some((p) => p.id === w.id) ? cur : [...cur, row];
        const spot = src ? { x: src.x + 28, y: src.y + 28 } : spotFor(has, w.id);
        return patchPlace(has, w.id, { out: true, x: spot.x, y: spot.y, z: topZ(has) });
      });
      setBase((b) => (b.some((p) => p.id === w.id) ? b : [...b, { id: w.id, out: false, x: 0, y: 0, w: w.w, z: w.z, on_mobile: w.on_mobile, mobile_ord: w.mobile_ord }]));
      widgetView.flash(w.id);
      toast.show(fromOther ? DRAWER.copied(w.name) : DRAWER.dupDone(nameOf(id)));
    },
    [themeId, refreshDoors, spotFor, toast, nameOf, change],
  );

  const trash = useCallback(
    (id: string, anchor?: HTMLElement | null) => {
      const name = nameOf(id);
      del.ask({
        kind: "trash",
        verb: "지우기",
        anchor,
        question: DRAWER.delQuestion(name),
        count: 1,
        unit: "개",
        doneText: DRAWER.delDone(name),
        run: async () => {
          const r = await widget_trash(id);
          if (r.ok && cfgId === id) setCfgId(null);
          return r;
        },
        restore: () => trash_restore([id]),
        after: () => void refreshDoors(),
      });
    },
    [del, nameOf, refreshDoors, cfgId],
  );

  const find = useCallback(
    (id: string) => {
      widgetView.flash(id);
      if (typeof document !== "undefined") document.querySelector(`[data-widget-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },
    [],
  );

  const api: DrawerApi = {
    widgets: items,
    ready: !!res,
    manage,
    themeId,
    mode: editing || mode === "ask" ? mode : null,
    editing,
    dirty,
    tab,
    setTab,
    cfgId,
    cfgTab,
    openCfg: (id, t = "ly") => {
      if (mode !== "open") setMode("open");
      setCfgId(id);
      setCfgTab(t);
    },
    setCfgTab,
    closeCfg: () => setCfgId(null),
    peek,
    setPeek,
    ghost,
    setGhost,
    canUndo: undoStack.length > 0,
    iconMode,
    setIconMode,
    open,
    requestClose,
    fold: () => setMode("mini"),
    unfold: () => setMode("open"),
    save,
    revert: () => void revert(),
    keep: () => void keep(),
    switched: switched
      ? { from: theme.themes.find((t) => t.id === switched.from)?.name ?? "", to: theme.current?.name ?? "" }
      : null,
    move: (id, x, y, record = false) => change((cur) => patchPlace(cur, id, { x: Math.max(0, Math.round(x)), y: Math.max(0, Math.round(y)) }), record),
    resize: (id, w, record = false) => {
      const k = kindOf(id);
      if (k) change((cur) => resizePlace(cur, id, k, w), record);
    },
    front: (id) =>
      change((cur) => {
        const me = cur.find((p) => p.id === id);
        if (!me || me.z === topZ(cur) - 1) return cur;
        return patchPlace(cur, id, { z: topZ(cur) });
      }, false),
    mark,
    takeOut,
    stash,
    stashAll: () => {
      change((cur) => cur.map((p) => ({ ...p, out: false })));
      setCfgId(null);
      toast.show(DRAWER.stashedAll);
    },
    tidyUp: () => {
      change((cur) => tidy(cur, new Map(server.map((w) => [w.id, w.kind])), deskWidth(), heights()));
      toast.show(DRAWER.tidied);
    },
    setMobile: (id, on) => {
      const k = kindOf(id);
      if (k && KINDS[k].mobileNever) return;
      change((cur) => patchPlace(cur, id, { on_mobile: on }));
    },
    moveMobile: (id, dir) => change((cur) => moveMobile(cur, id, dir)),
    undo: () => {
      const last = undoStack[undoStack.length - 1];
      if (!last) {
        toast.show(DRAWER.noUndo);
        return;
      }
      setUndo((u) => u.slice(0, -1));
      setDraft(mergePlaces(last, server));
      toast.show(DRAWER.undone);
    },
    restoreHistory: (hist, when) => {
      change((cur) => {
        const m = new Map(hist.map((p) => [p.id, p]));
        return cur.map((p) => (m.has(p.id) ? { ...m.get(p.id)!, id: p.id } : { ...p, out: false }));
      });
      toast.show(DRAWER.restored(when));
    },
    create,
    copy,
    trash,
    find,
    refresh: refreshDoors,
  };

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
