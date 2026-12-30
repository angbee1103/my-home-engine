"use client";
/**
 * 공동 창고창(W7-② · 시안 World-Sys `sxStoreV` `sxMove` · D11-W7-2 4장 · 5장) — 세계에 하나 · 어느 대화방에서나 넣고 꺼내요.
 * - 탭 [창고 5/50] / [내 가방에서 넣기] · 칸 20개씩 · 칸을 누르면 개수를 고르고 [꺼내기] / [창고에 넣기]. 아래에 접힌 기록.
 * - 못 넣는 물건(주고받을 수 없음 · 퀘스트 · 교환이 잠근 것)은 보이되 막힘 + 까닭. 마지막 답은 서버(누가 먼저 꺼냈으면 알려 주고 새로 받아요).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { dayLabel } from "@/lib/world/day";
import { w_store, w_store_put, w_store_take } from "@/lib/world/data";
import { STORE } from "@/lib/world/limits";
import { stampText } from "@/lib/text/date";
import { ET } from "@/lib/world/textBase";
import { KT } from "@/lib/world/textCraft";
import type { PlayView, StoreFace, StoreView } from "@/lib/world/types";
import world from "../world.module.css";
import { FindRow, useFind } from "./BagFind";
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
  const go = (t: Tab) => (setTab(t), setPage(1), setSel(""), f.set({ q: "", cat: "" }));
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
      <FindRow f={f} rows={src} cats={got.cats} testId="store-find" />
      <ul className={bagCss.inv} data-k="inv" data-testid="store-grid" aria-label={T.grid[tab]} style={{ counterReset: `slot ${from}` }}>
        {shown.map((x, i) => (
          <li key={x?.id ?? `e${i}`}>
            {x ? (
              <button type="button" className={bagCss.is} data-k="is" data-rar={x.rar.c} aria-pressed={x.id === sel} aria-label={T.cell(x.n, x.c)} onClick={() => setSel(x.id === sel ? "" : x.id)} data-testid="store-cell">
                <b>{x.n}</b>
                <em>×{x.c}</em>
              </button>
            ) : (
              <span className={bagCss.is} data-k="is" data-empty="1" aria-hidden="true" />
            )}
          </li>
        ))}
      </ul>
      <Pager page={p} pages={pages} onGo={setPage} />
      {/* 답을 기다리는 동안 다른 칸을 골랐으면 그 칸은 안 닫아요 */}
      {it ? <Picked key={it.id} at={at} got={got} it={it} tab={tab} act={act} onClose={() => setSel((now) => (now === it.id ? "" : now))} /> : null}
      <button type="button" className={styles.back} aria-expanded={log} onClick={() => setLog((x) => !x)} data-testid="store-log-open">
        {T.log(got.log.length)} {log ? "▲" : "▼"}
      </button>
      {log ? <Log v={v} got={got} /> : null}
      <p className={world.small}>{T.foot(got.take, got.where)}</p>
    </>
  );
}

function Picked({ at, got, it, tab, act, onClose }: { at: string; got: StoreView; it: StoreFace; tab: Tab; act: ReturnType<typeof useMake>; onClose: () => void }) {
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
