"use client";
/**
 * 공동 창고창(W7-② · 시안 World-Sys `sxStoreV` `sxMove` · D11-W7-2 4장 · 5장) — 세계에 하나 · 어느 대화방에서나 넣고 꺼내요.
 * - 찾기 줄(분류 · 이름 · 휴지통)은 가방과 같은 조각. 휴지통 = 골라 버리기 — [창고] 탭이면 창고에서 바로, [내 가방에서 넣기] 탭이면 내 가방에서(2026-12-30).
 * - 탭 [창고 5/50] / [내 가방에서 넣기] · 칸 20개씩 · 칸을 누르면 개수를 고르고 [꺼내기] / [창고에 넣기]. 아래에 접힌 기록.
 * - 못 넣는 물건(주고받을 수 없음 · 퀘스트 · 교환이 잠근 것)은 보이되 막힘 + 까닭. 마지막 답은 서버(누가 먼저 꺼냈으면 알려 주고 새로 받아요).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { dayLabel } from "@/lib/world/day";
import { w_item_drop, w_store, w_store_drop, w_store_put, w_store_take } from "@/lib/world/data";
import { STORE } from "@/lib/world/limits";
import { stampText } from "@/lib/text/date";
import { ET } from "@/lib/world/textBase";
import { WORLD_WHY } from "@/lib/world/text";
import { BT } from "@/lib/world/textBag";
import { KT } from "@/lib/world/textCraft";
import type { MakeDone, PlayView, StoreFace, StoreView } from "@/lib/world/types";
import type { Result } from "@/lib/data/types";
import world from "../world.module.css";
import { FindRow, useFind } from "./BagFind";
import { DropManyBar, lockWhy } from "./DropMany";
import bagCss from "./bag.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { PaneWait, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";

const T = ET.store;
type Tab = "out" | "in";

export function StorePane({ v, room, tick, onDone }: PaneProps) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_store", [c?.id ?? "", room?.id ?? null], () => w_store(c!.id, room?.id ?? null), !!c, true);
  const got: StoreView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="store-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={got.char.id} v={v} at={room?.id ?? ""} got={got} onDone={onDone} />}
    </div>
  );
}

function Body({ v, at, got, onDone }: { v: PlayView; at: string; got: StoreView; onDone: () => void }) {
  const [tab, setTab] = useState<Tab>("out");
  const [page, setPage] = useState(1);
  const [sel, setSel] = useState("");
  const [log, setLog] = useState(false);
  const act = useMake(onDone);
  const src = tab === "out" ? got.rows : got.mine;
  // 빈칸까지 보여요(시안) — 칸 수를 줄인 세계면 든 것이 더 많을 수 있어요 · 가방에 제한이 없으면 든 것만
  const f = useFind(src, () => setPage(1));
  const list = f.on ? f.got : src;
  const cells = f.on ? list.length : Math.max(src.length, tab === "out" ? got.slots : got.bag);
  const pages = Math.max(1, Math.ceil(cells / STORE.per));
  const p = Math.min(page, pages);
  const from = (p - 1) * STORE.per;
  const shown = Array.from({ length: Math.min(STORE.per, Math.max(0, cells - from)) }, (_, i) => list[from + i] ?? null);
  const it = src.find((x) => x.id === sel);
  /** 골라 버리기 — null = 끔 */
  const [bin, setBin] = useState<string[] | null>(null);
  const drops = (bin ?? []).flatMap((id) => src.filter((x) => x.id === id && !lockWhy(x)));
  // 꺼내기에 승인을 받는 창고는 버리기도 GM 쪽만 — 내 가방의 것은 어디서나 버릴 수 있어요
  const noDrop = !got.can ? KT.away : tab === "in" ? "" : (got.why ?? (got.take === "gm" && !got.gm ? WORLD_WHY.store_drop_gm : ""));
  const me = got.char.id;
  const drop = (rows: { id: string; n: number }[], said: string) => act.run(() => (tab === "out" ? w_store_drop(at, me, rows) : bagDrop(at, me, rows)), () => said);
  const go = (t: Tab) => (setTab(t), setPage(1), setSel(""), setBin(null), f.set({ q: "", cat: "" }));
  const flip = (x: StoreFace) => (bin ? setBin(bin.includes(x.id) ? bin.filter((y) => y !== x.id) : [...bin, x.id]) : setSel(x.id === sel ? "" : x.id));
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={T.tabList}>
        {(["out", "in"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => go(t)} data-testid={`store-tab-${t}`}>
            {t === "out" ? T.tabs.out(got.rows.length, got.slots) : T.tabs.in}
          </button>
        ))}
      </div>
      {got.why ? <p className={world.small}>{got.why}</p> : !got.can ? <p className={world.small}>{KT.away}</p> : null}
      {!src.length ? <p className={world.small}>{tab === "out" ? T.empty : T.emptyBag}</p> : null}
      <FindRow f={f} rows={src} cats={got.cats} testId="store-find" bin={{ on: bin !== null, off: act.busy, why: noDrop, onFlip: () => (setSel(""), setBin(bin ? null : [])) }} />
      <ul className={bagCss.inv} data-k="inv" data-testid="store-grid" aria-label={T.grid[tab]} style={{ counterReset: `slot ${from}` }}>
        {shown.map((x, i) => (
          <li key={x?.id ?? `e${i}`}>
            {x ? (
              <button type="button" className={bagCss.is} data-k="is" data-rar={x.rar.c} aria-pressed={bin ? bin.includes(x.id) : x.id === sel} disabled={bin !== null && x.lock !== ""} aria-label={bin ? [BT.many.pick(x.n), lockWhy(x)].filter(Boolean).join(" · ") : T.cell(x.n, x.c)} onClick={() => flip(x)} data-testid="store-cell">
                <b>{x.n}</b>
                <em>{bin && x.lock ? lockWhy(x) : `×${x.c}`}</em>
              </button>
            ) : (
              <span className={bagCss.is} data-k="is" data-empty="1" aria-hidden="true" />
            )}
          </li>
        ))}
      </ul>
      <Pager page={p} pages={pages} onGo={setPage} />
      {/* 답을 기다리는 동안 다른 칸을 골랐으면 그 칸은 안 닫아요 */}
      {bin && !noDrop ? <DropManyBar hint={tab === "out" ? BT.many.boxNote : undefined} list={drops} busy={act.busy} onClose={() => setBin(null)} onGo={() => (setBin(null), void drop(drops.map((x) => ({ id: x.id, n: x.c })), BT.many.did(drops.length)))} /> : null}
      {it && !bin ? <Picked key={it.id} at={at} got={got} it={it} tab={tab} act={act} noDrop={noDrop || lockWhy(it)} onDrop={(n) => drop([{ id: it.id, n }], T.dropped)} onClose={() => setSel((now) => (now === it.id ? "" : now))} /> : null}
      <button type="button" className={styles.back} aria-expanded={log} onClick={() => setLog((x) => !x)} data-testid="store-log-open">
        {T.log(got.log.length)} {log ? "▲" : "▼"}
      </button>
      {log ? <Log v={v} got={got} /> : null}
      <p className={world.small}>{T.foot(got.take, got.where)}</p>
    </>
  );
}

/** 내 가방에서 버리기(가방의 문 그대로) — 이 창의 답 모양으로 */
async function bagDrop(at: string, me: string, rows: { id: string; n: number }[]): Promise<Result<MakeDone>> {
  const r = await w_item_drop(at, me, rows, 1);
  return r.ok ? { ok: true, data: { settled: false } } : r;
}

type PickedProps = { at: string; got: StoreView; it: StoreFace; tab: Tab; act: ReturnType<typeof useMake>; /** 창고에서 바로 버리기(2026-12-30) — 못 버리는 까닭 */ noDrop: string; onDrop: (n: number) => Promise<MakeDone | null>; onClose: () => void };
function Picked({ at, got, it, tab, act, noDrop, onDrop, onClose }: PickedProps) {
  const [ask, setAsk] = useState(false);
  const [want, setN] = useState(1);
  const n = Math.max(1, Math.min(want, it.free));
  const me = got.char.id;
  const asks = tab === "out" && got.take === "gm" && !got.gm;
  const why = got.why ?? it.why;
  const go = async () => {
    const d = await act.run(() => (tab === "out" ? w_store_take(at, me, it.id, n) : w_store_put(at, me, it.id, n)), (r) => (r.asked ? ET.ask.sent : tab === "out" ? T.took : T.did));
    if (d) onClose();
  };
  return (
    <section className={bagCss.pick} data-k="pick" data-slim="1" role="region" aria-label={it.n} data-testid="store-picked">
      <header>
        <b>{T.times(it.n, it.c)}</b>
        <button type="button" className={play.ib} aria-label={T.close} onClick={onClose}>
          ✕
        </button>
        <span className={bagCss.tags}>
          {[it.cat, it.rar.n].filter(Boolean).map((t) => (
            <span key={t} className={play.chip}>
              {t}
            </span>
          ))}
        </span>
      </header>
      {it.d ? <p>{it.d}</p> : null}
      {it.free > 1 ? (
        <div className={bagCss.step}>
          <Button data-k="btn" aria-label={T.less} disabled={n <= 1} onClick={() => setN(n - 1)}>
            −
          </Button>
          <b data-testid="store-n">{T.count(n)}</b>
          <Button data-k="btn" aria-label={T.more} disabled={n >= it.free} onClick={() => setN(n + 1)} data-testid="store-more">
            +
          </Button>
          <Button data-k="btn" disabled={n >= it.free} onClick={() => setN(it.free)} data-testid="store-all">
            {T.all}
          </Button>
        </div>
      ) : null}
      <Button data-k="btn pri" className={bagCss.main} tone="solid" disabled={act.busy || !got.can || !!why} onClick={() => void go()} data-testid="store-go">
        {asks ? T.ask : tab === "out" ? T.take : T.put}
      </Button>
      {tab === "out" && !noDrop ? (
        <>
          {ask ? <p role="alert">{BT.dropAsk(T.times(it.n, n))}</p> : null}
          <div className={bagCss.acts}>
            <Button data-k="btn" tone={ask ? "danger" : undefined} disabled={act.busy} onClick={() => (ask ? void onDrop(n).then((d) => d && onClose()) : setAsk(true))} data-testid="store-drop">
              {BT.drop}
            </Button>
            {ask ? (
              <Button data-k="btn" onClick={() => setAsk(false)}>
                {BT.cancel}
              </Button>
            ) : null}
          </div>
        </>
      ) : null}
      {why ? (
        <p className={bagCss.hint} data-testid="store-why">
          {why}
        </p>
      ) : null}
    </section>
  );
}

/** 넣고 뺀 기록 — 새것부터 · 거점 비용으로 빠진 것도. 일차 표시를 끈 세계는 날짜로 */
function Log({ v, got }: { v: PlayView; got: StoreView }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(got.log.length / STORE.logPer));
  const p = Math.min(page, pages);
  if (!got.log.length) return <p className={world.small}>{T.logNone}</p>;
  return (
    <>
      <ul className={styles.list} data-testid="store-log">
        {got.log.slice((p - 1) * STORE.logPer, p * STORE.logPer).map((x, i) => (
          <li key={`${x.at}${i}`} className={styles.it} data-k="qit">
            <p>
              <b>{x.who}</b> · {T.did1(x.k, x.items, x.fac)}
            </p>
            <small>{v.day.rules.dayOn ? dayLabel(v.day.rules, x.day) : stampText(x.at)}</small>
          </li>
        ))}
      </ul>
      <Pager page={p} pages={pages} onGo={setPage} />
    </>
  );
}
