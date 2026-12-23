"use client";
/**
 * 성장창(W7-③ · 시안 World-Sys `sxTrainV` · D11-W7-3 5장) — 탭 [스탯] / [기록]. 보기만 하는 창이에요.
 * - 스탯: 이름으로 찾기 · 오늘 남은 훈련 · 주스탯과 특성(막대) · 훈련하는 곳(지금 갈 수 있는 곳의 진입만 — 서버가 골라요 · Y131).
 * - 훈련은 그 장소의 진입 버튼으로 · 교육은 MPC 창에서 해요.
 */
import { useState } from "react";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { stampText } from "@/lib/text/date";
import { w_growth } from "@/lib/world/data";
import { dayLabel } from "@/lib/world/day";
import { GROWTH } from "@/lib/world/limits";
import { GT } from "@/lib/world/textLetter";
import type { GrowthView, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Bar, PaneWait, WhoPick, useFresh, useWho, type PaneProps } from "./SysParts";

export function GrowthPane({ v, room, tick }: PaneProps) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_growth", [c?.id ?? "", room?.id ?? null], () => w_growth(c!.id, room?.id ?? null), !!c, true);
  const got: GrowthView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="growth-pane">
      <h3 data-k="sub">{GT.title}</h3>
      <WhoPick {...who} label={GT.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={got.char.id} v={v} got={got} />}
    </div>
  );
}

function Body({ v, got }: { v: PlayView; got: GrowthView }) {
  const [tab, setTab] = useState<"stat" | "log">("stat");
  const [find, setFind] = useState("");
  const [page, setPage] = useState({ trait: 1, log: 1 });
  const q = find.trim();
  const fit = <T extends { n: string }>(list: T[]) => list.filter((x) => !q || x.n.includes(q));
  const stats = fit(got.stats);
  const traits = fit(got.traits);
  const cut = <T,>(list: T[], per: number, at: number) => {
    const pages = Math.max(1, Math.ceil(list.length / per));
    const p = Math.min(at, pages);
    return { p, pages, shown: list.slice((p - 1) * per, p * per) };
  };
  const tr = cut(traits, GROWTH.traits, page.trait);
  const log = cut(got.log, GROWTH.per, page.log);
  const score = (x: { n: string; v: number }, max: number) => (
    <li key={x.n} className={styles.it} data-k="qit" data-testid="growth-stat">
      <span className={styles.score}>
        <b>{x.n}</b>
        <small>{GT.val(x.v, max)}</small>
      </span>
      <Bar pct={Math.max(0, Math.min(100, Math.round((100 * x.v) / Math.max(1, max))))} label={x.n} />
    </li>
  );
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={GT.tabList}>
        {(["stat", "log"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => setTab(t)} data-testid={`growth-tab-${t}`}>
            {t === "stat" ? GT.tabs.stat : GT.tabs.log(got.log.length)}
          </button>
        ))}
      </div>
      {tab === "log" ? (
        <>
          {got.log.length ? (
            <ul className={styles.list} data-testid="growth-log">
              {log.shown.map((x, i) => (
                <li key={`${x.at}${i}`} className={styles.it} data-k="qit">
                  <p>
                    <b>{GT.row(x.k, x.n)}</b>
                  </p>
                  <small>{[v.day.rules.dayOn ? dayLabel(v.day.rules, x.day) : stampText(x.at), x.res, x.cost].filter(Boolean).join(" · ")}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className={world.small}>{GT.noLog}</p>
          )}
          <Pager page={log.p} pages={log.pages} onGo={(n) => setPage({ ...page, log: n })} />
          <p className={world.small}>{GT.logFoot}</p>
        </>
      ) : (
        <>
          <input type="search" className={world.input} value={find} placeholder={GT.find} aria-label={GT.find} onChange={(e) => setFind(e.target.value)} data-testid="growth-find" />
          <p className={world.small} data-testid="growth-left">
            {got.acts ? GT.left(got.acts.left, got.acts.max) : GT.free}
          </p>
          <h4 className={styles.sub}>{GT.stats(got.max.stat)}</h4>
          {stats.length ? <ul className={styles.list}>{stats.map((x) => score(x, got.max.stat))}</ul> : <p className={world.small}>{GT.noStat}</p>}
          {got.traits.length ? (
            <>
              <h4 className={styles.sub}>{GT.traits(got.max.trait)}</h4>
              {traits.length ? <ul className={styles.list}>{tr.shown.map((x) => score(x, got.max.trait))}</ul> : <p className={world.small}>{GT.noTrait}</p>}
              <Pager page={tr.p} pages={tr.pages} onGo={(n) => setPage({ ...page, trait: n })} />
            </>
          ) : null}
          <h4 className={styles.sub}>{GT.where}</h4>
          {got.where.length ? (
            <ul className={styles.list} data-testid="growth-where">
              {got.where.map((w, i) => (
                <li key={i} className={styles.it} data-k="qit">
                  <p>
                    <b>{GT.at(w.place, w.name)}</b>
                  </p>
                  <small>{GT.act(w.n)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className={world.small}>{GT.noWhere}</p>
          )}
          <p className={world.small}>{GT.foot}</p>
        </>
      )}
    </>
  );
}
