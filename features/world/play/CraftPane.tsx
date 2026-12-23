"use client";
/**
 * 제작창(W7-① · 시안 World-Sys `sxCraftV` · D11-W7-1 5장) — 아는 레시피만 떠요(안 배운 것은 서버가 이름도 안 보내요 — Y104).
 * - 탭 만들 수 있음 / 전체 / 만드는 중(있을 때만) · 이름과 재료로 찾기 · 펼치면 재료 · 판정 · 등급 확률 · 걸리는 시간 · [만들기].
 * - 화면은 무엇을 만들지만 보내요. 굴림 · 등급 · 완성되는 때는 서버의 답을 그대로 그려요(Y106).
 * - 방금 만든 것은 재료가 떨어져도 결과를 볼 수 있게 펼친 채 남아요.
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { w_craft, w_craft_make, w_craft_take } from "@/lib/world/data";
import { CRAFT } from "@/lib/world/limits";
import { ET } from "@/lib/world/textBase";
import { KT } from "@/lib/world/textCraft";
import type { CraftView, RecipeFace } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Facts, PaneWait, Row, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";
import { useNow } from "./useNow";

const T = KT.craft;
type Tab = "can" | "all" | "job";

export function CraftPane({ v, room, tick, onDone, fac }: PaneProps & { /** 시설 카드로 열었으면 그 시설에서 만드는 것만(W7-②) */ fac: { id: string; n: string } | null }) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_craft", [c?.id ?? "", room?.id ?? null], () => w_craft(c!.id, room?.id ?? null), !!c, true);
  const got: CraftView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, got?.jobs.filter((j) => !j.done).map((j) => j.ends) ?? []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="craft-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={got.char.id} at={room?.id ?? ""} got={got} onDone={onDone} fac={fac} />}
    </div>
  );
}

const hits = (r: RecipeFace, s: string) => r.n.includes(s) || r.mats.some((m) => m.n.includes(s));

function Body({ at, got: all, onDone, fac }: { at: string; got: CraftView; onDone: () => void; fac: { id: string; n: string } | null }) {
  const [only, setOnly] = useState(fac);
  const got = only ? { ...all, recipes: all.recipes.filter((r) => r.fac?.id === only.id) } : all;
  const [want, setTab] = useState<Tab>(fac ? "all" : "can");
  const [text, setText] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [res, setRes] = useState<Record<string, { win: boolean; text: string }>>({});
  const now = useNow(10_000);
  const narrow = useNarrow();
  const per = narrow ? CRAFT.perMobile : CRAFT.per;
  const act = useMake(onDone);
  const me = got.char.id;
  const tab = want === "job" && !got.jobs.length ? "can" : want;
  const go = (t: Tab) => (setTab(t), setPage(1), setOpen(null));
  const s = text.trim();
  const can = got.recipes.filter((r) => r.ready);
  const rows = (tab === "can" ? got.recipes.filter((r) => r.ready || r.id === open) : got.recipes).filter((r) => !s || hits(r, s));
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const p = Math.min(page, pages);
  const make = async (r: RecipeFace) => {
    const d = await act.run(() => w_craft_make(at, me, r.id), (x) => (x.res?.win === false ? T.failed : r.mins ? T.began : T.made));
    if (d?.res) setRes((m) => ({ ...m, [r.id]: d.res! }));
  };
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={T.tabList}>
        {(["can", "all", ...(got.jobs.length ? (["job"] as const) : [])] as const).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => go(t)} data-testid={`craft-tab-${t}`}>
            {T.tabs[t](t === "can" ? can.length : t === "all" ? got.recipes.length : got.jobs.length)}
          </button>
        ))}
      </div>
      {!got.can ? <p className={world.small}>{KT.away}</p> : null}
      {only ? (
        <p className={world.small} data-testid="craft-only">
          {ET.craft.only(only.n)}{" "}
          <Button data-k="btn" onClick={() => setOnly(null)} data-testid="craft-only-off">
            {ET.craft.all}
          </Button>
        </p>
      ) : null}
      {tab === "job" ? (
        <ul className={styles.list} data-testid="craft-jobs">
          {got.jobs.map((j) => (
            <li key={j.id} className={styles.it} data-k="qit" data-ready={j.done ? "1" : undefined} data-testid="craft-job">
              <div className={styles.head} data-still="1">
                <span>
                  <b>
                    {j.n}
                    {j.c > 1 ? ` ×${j.c}` : ""}
                    {j.grade ? ` · ${j.grade}` : ""}
                  </b>
                  <small>{j.done ? T.doneSub : T.leftSub(Math.max(1_000, Date.parse(j.ends) - now))}</small>
                </span>
                <span className={styles.mark}>{j.done ? T.done : T.doing}</span>
              </div>
              {j.done ? (
                <div className={styles.acts}>
                  <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can} onClick={() => void act.run(() => w_craft_take(at, me, j.id), () => T.took)} data-testid="craft-take">
                    {T.take}
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <>
          <input
            className={world.input}
            type="search"
            value={text}
            placeholder={T.find}
            aria-label={T.find}
            onChange={(e) => {
              setText(e.target.value);
              setPage(1);
            }}
            data-testid="craft-find"
          />
          {s && rows.length ? <p className={world.small}>{T.found(s, rows.length)}</p> : null}
          {rows.length ? (
            <>
              <ul className={styles.list} data-testid="craft-list">
                {rows.slice((p - 1) * per, p * per).map((r) => (
                  <Row key={r.id} testId="recipe" name={r.n} sub={r.mats.map((m) => `${m.n} ${m.have}/${m.need}`).join(" · ")} mark={r.ready ? T.ready : ""} open={open === r.id} onOpen={() => setOpen(open === r.id ? null : r.id)}>
                    <Facts rows={factsOf(r, got.die)} />
                    {res[r.id] ? (
                      <p className={styles.res} data-ok={res[r.id]!.win ? "1" : "0"} role="status" data-testid="craft-res">
                        {res[r.id]!.text}
                      </p>
                    ) : null}
                    <div className={styles.acts} data-full="1">
                      <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can || r.why !== null} onClick={() => void make(r)} data-testid="craft-make">
                        {r.mins ? T.start : T.make}
                      </Button>
                    </div>
                    {r.why ? (
                      <p className={styles.why} data-testid="craft-why">
                        {r.why}
                      </p>
                    ) : got.act ? (
                      <p className={styles.why}>{T.actOne}</p>
                    ) : null}
                  </Row>
                ))}
              </ul>
              <Pager page={p} pages={pages} onGo={setPage} />
            </>
          ) : (
            <p className={world.small}>{s ? T.foundNone(s) : tab === "can" && got.recipes.length ? T.noneCan : T.noneAll}</p>
          )}
          {tab === "all" ? <p className={world.small}>{T.foot}</p> : null}
        </>
      )}
    </>
  );
}

function factsOf(r: RecipeFace, die: string): (readonly [string, string])[] {
  const K = T.row;
  return [
    [K.mats, r.mats.map((m) => `${m.n} ×${m.need}`).join(" + ")],
    [K.out, r.out],
    [K.at, r.fac ? T.at.fac(r.fac.n, r.fac.lv) : T.at.any],
    [K.roll, T.roll(r.stat, die, r.dc)],
    ...(r.grade ? [[K.grade, r.grade.rows.map((g) => (r.grade!.how === "prob" ? T.prob(g.n, g.p, "") : T.score(g.n, g.p, ""))).join(" · ")] as const] : []),
    [K.time, r.mins ? T.mins(r.mins) : T.now],
    [K.from, r.learned ? T.from.learn : T.from.start],
  ];
}
