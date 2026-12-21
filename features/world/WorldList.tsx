"use client";

/**
 * 세계 목록(시안 10-5 PC · 10-6 폰) — 내 세계 / 둘러보기 / 완결 · 찾기 · 카드 · 쪽 · 오른쪽 소개 칸(폰은 소개가 화면을 채워요).
 * 볼 수 있는 세계만 서버에서 와요(준비 중인 세계는 GM 쪽에게만). 목록 자체는 홈의 색 · 글꼴, 소개 칸은 그 세계의 색 · 글꼴이에요.
 */
import { useCallback, useEffect, useMemo } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { DoorGate } from "@/components/common/Gate";
import { Pager } from "@/components/common/list/Pager";
import { SearchBox } from "@/components/common/list/SearchBox";
import { replaceQuery, useListQuery, useQueryParam } from "@/components/common/list/useListQuery";
import { toViewer, useDoor, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { useNarrow } from "@/lib/shell/useNarrow";
import { w_list } from "@/lib/world/data";
import { WORLD_PER } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import { LIST_TABS, isListTab, matches, tabOf, type ListTab } from "@/lib/world/view";
import { NewWorldDialog } from "./NewWorldDialog";
import { OfferBand } from "./OfferBand";
import { WorldCardButton } from "./WorldCardButton";
import { WorldIntro } from "./WorldIntro";
import { WorldOff } from "./WorldOff";
import styles from "./world.module.css";

export function WorldList({ boardId }: { boardId: string }) {
  const narrow = useNarrow();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const result = useDoor("w_list", [boardId], () => w_list(boardId), true, true);
  const query = useListQuery();
  const rawTab = useQueryParam("tab");
  const sel = useQueryParam("w");
  const creating = useQueryParam("new") === "1";

  const loggedIn = me.id !== null;
  const tab: ListTab = isListTab(rawTab) && (loggedIn || rawTab !== "mine") ? rawTab : loggedIn ? "mine" : "look";
  const data = result.data?.ok ? result.data.data : null;
  const open = data?.cards.find((c) => c.id === sel) ?? null;

  const close = useCallback(() => replaceQuery({ w: null }), []);
  // Esc로 소개 칸을 닫아요(창이 떠 있으면 그 창이 먼저)
  const openId = open?.id ?? null;
  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && !document.querySelector("dialog[open]")) close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [openId, close]);

  const hits = useMemo(() => (data ? data.cards.filter((c) => matches(c, query.q)) : []), [data, query.q]);
  if (!result.data || !viewer.data) return null;
  if (!result.data.ok) {
    if (result.data.error === "blocked") return <WorldOff />;
    return (
      <main>
        <DoorGate error="notfound" next={ROUTES.board(boardId)} />
      </main>
    );
  }
  if (!data) return null;

  const tabs = LIST_TABS.filter((t) => t !== "mine" || loggedIn);
  const inTab = hits.filter((c) => tabOf(c) === tab);
  const per = narrow ? WORLD_PER.mobile : open ? WORLD_PER.pcOpen : WORLD_PER.pc;
  const pages = Math.max(1, Math.ceil(inTab.length / per));
  const page = Math.min(query.page, pages);
  const shown = inTab.slice((page - 1) * per, page * per);
  const goTab = (t: ListTab) => replaceQuery({ tab: t, page: null });
  // 다른 탭에 맞는 세계가 있으면 그리로 가는 단추(찾는 중이거나 이 탭이 비었을 때)
  const other = tabs.filter((t) => t !== tab).map((t) => [t, hits.filter((c) => tabOf(c) === t).length] as const).filter(([, n]) => n > 0);

  const list = (
    <section className={styles.list} aria-labelledby="world-list-title">
      <header className={styles.head}>
        <h1 id="world-list-title">{data.board.name || WT.title}</h1>
        <span className={styles.space} />
        {data.can_create ? (
          <Button tone="solid" onClick={() => replaceQuery({ new: "1" })} data-testid="world-new">
            {WT.newWorld}
          </Button>
        ) : null}
        {!loggedIn ? <ButtonLink href={ROUTES.login(ROUTES.board(boardId))}>로그인</ButtonLink> : null}
      </header>
      {data.offers.map((o) => (
        <OfferBand key={o.world_id} offer={o} />
      ))}
      <SearchBox value={query.q} onChange={(q) => query.set({ q })} label={WT.find} placeholder={WT.findPh} />
      <div className={styles.tabs} role="group" aria-label={WT.tabList}>
        {tabs.map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => goTab(t)} data-testid={`world-tab-${t}`}>
            {WT.tabs[t]}
          </button>
        ))}
        <span className={styles.count}>{WT.count(inTab.length)}</span>
      </div>
      {shown.length ? (
        <ul className={styles.grid} data-open={open ? "1" : undefined}>
          {shown.map((c) => (
            <li key={c.id}>
              <WorldCardButton card={c} viewer={me} view={data.board.view} on={c.id === open?.id} onPick={() => replaceQuery({ w: c.id === open?.id ? null : c.id })} />
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.empty} data-testid="world-empty">
          <p>{query.q ? WT.noMatch(query.q) : WT.empty[tab]}</p>
          {other.map(([t, n]) => (
            <Button key={t} onClick={() => goTab(t)}>
              {WT.other(WT.tabs[t], n)}
            </Button>
          ))}
        </div>
      )}
      <Pager page={page} pages={pages} onGo={(n) => query.set({ page: n })} />
    </section>
  );

  return (
    <main className={styles.place} data-testid="world-list" data-open={open ? "1" : undefined}>
      {narrow && open ? null : list}
      {open ? <WorldIntro key={open.id} card={open} viewer={me} view={data.board.view} boardId={boardId} onClose={close} onMoved={(t) => goTab(t)} /> : null}
      <NewWorldDialog
        open={creating && data.can_create}
        boardId={boardId}
        onClose={() => replaceQuery({ new: null })}
        onMade={(id) => replaceQuery({ new: null, tab: "mine", q: null, page: null, w: id, it: "gm" })}
      />
    </main>
  );
}
