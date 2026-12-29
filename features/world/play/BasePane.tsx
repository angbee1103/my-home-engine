"use client";
/**
 * 거점창(W7-② · 시안 World-Sys `sxBaseV` · D11-W7-2 5장) — 지금 보는 방이 있는 베이스캠프의 시설만(레벨은 베이스캠프마다 따로).
 * - 펼치면 지금 · 다음 레벨의 효과 · 비용 · 짓는 조건 · 비용 내는 곳 · [짓기] / [N레벨로 올리기]. "GM 승인"인 시설은 [GM에게 부탁하기].
 * - 화면은 무엇을 어디서 낼지만 보내요. 몇 레벨이 되는지 · 비용 · 효과는 서버의 답을 그대로 그려요(Y116).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import type { PayFrom } from "@/lib/world/bases";
import { w_base, w_base_build } from "@/lib/world/data";
import { BASE } from "@/lib/world/limits";
import { ET } from "@/lib/world/textBase";
import { KT } from "@/lib/world/textCraft";
import type { BaseView, FacFace } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import styles from "./quest.module.css";
import { Facts, PaneWait, Row, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";

const T = ET.base;

export function BasePane({ v, room, tick, onDone, fac }: PaneProps & { /** 시설 카드로 열었으면 그 시설을 펼친 채 */ fac: string }) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_base", [c?.id ?? "", room?.id ?? null], () => w_base(c!.id, room?.id ?? null), !!c, true);
  const got: BaseView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="base-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} /> : <Body key={`${got.char.id}${room?.id ?? ""}${fac}`} at={room?.id ?? ""} got={got} onDone={onDone} fac={fac} />}
    </div>
  );
}

function Body({ at, got, onDone, fac }: { at: string; got: BaseView; onDone: () => void; fac: string }) {
  const [open, setOpen] = useState<string | null>(fac || null);
  const [page, setPage] = useState(1);
  const [pay, setPay] = useState<PayFrom>("inv");
  const act = useMake(onDone);
  const per = useNarrow() ? BASE.perMobile : BASE.per;
  if (got.place === null) return <p className={world.small} data-testid="base-away">{T.away}</p>;
  const pages = Math.max(1, Math.ceil(got.facs.length / per));
  const p = Math.min(page, pages);
  return (
    <>
      <p className={world.small} data-testid="base-place">{T.at(got.place)}</p>
      {!got.can ? <p className={world.small}>{KT.away}</p> : null}
      {got.facs.length ? (
        <>
          <ul className={styles.list} data-testid="base-list">
            {got.facs.slice((p - 1) * per, p * per).map((f) => (
              <Row key={f.id} testId="fac" name={f.n} sub={f.lv ? `${T.lvOf(f.lv, f.max)}${f.eff ? ` · ${f.eff}` : ""}` : T.zero} mark={f.lv >= f.max ? T.max : ""} open={open === f.id} onOpen={() => setOpen(open === f.id ? null : f.id)}>
                <Fac at={at} me={got.char.id} f={f} got={got} pay={pay} onPay={setPay} act={act} />
              </Row>
            ))}
          </ul>
          <Pager page={p} pages={pages} onGo={setPage} />
        </>
      ) : (
        <p className={world.small}>{T.none}</p>
      )}
      <p className={world.small}>{T.foot}</p>
      {got.facs.some((f) => f.next) ? <p className={world.small}>{T.footPay}</p> : null}
    </>
  );
}

function Fac({ at, me, f, got, pay, onPay, act }: { at: string; me: string; f: FacFace; got: BaseView; pay: PayFrom; onPay: (p: PayFrom) => void; act: ReturnType<typeof useMake> }) {
  const n = f.next;
  const K = T.row;
  const from = f.pays.find((x) => x.from === pay) ?? f.pays[0];
  const why = f.ask ? T.waiting(f.ask) : (from?.why ?? "");
  const asks = f.who === "gm" && !got.gm;
  const cond = f.cond === "none" ? T.cond.none : f.cond === "ok" ? T.cond.ok : f.need || T.cond.no;
  const go = () => void act.run(() => w_base_build(at, me, f.id, from!.from), (r) => (r.asked ? ET.ask.sent : n!.lv === 1 ? T.built(f.n) : T.upped(f.n, n!.lv)));
  return (
    <>
      {f.pic ? <CroppedImage img={{ file: f.pic }} ratio={null} alt="" className={styles.art} /> : null}
      <Facts
        rows={[
          [K.now, f.lv ? `${T.lv(f.lv)} · ${f.eff || T.noEff}` : T.zero],
          ...(n
            ? ([
                [K.next(n.lv), [n.eff || T.noEff, n.news.length ? T.news(n.news) : ""].filter((x) => x).join(" · ")],
                [K.cost, T.cost(n.items.map((i) => ({ n: i.n, c: i.need })), n.coin, got.coin)],
              ] as const)
            : []),
          [K.cond, `${cond} · ${T.who[f.who]}`],
          [K.max, String(f.max)],
        ]}
      />
      {n && from ? (
        <>
          {f.pays.length > 1 && n.items.length ? (
            <div className={styles.pickRow}>
              <small>{T.pay}</small>
              <div className={play.seg} data-k="seg" role="group" aria-label={T.pay}>
                {f.pays.map((x) => (
                  <button key={x.from} type="button" aria-pressed={x.from === from.from} onClick={() => onPay(x.from)} data-testid={`fac-pay-${x.from}`}>
                    {T.from[x.from]}
                  </button>
                ))}
              </div>
            </div>
          ) : n.items.length ? (
            <small>
              {T.pay}: {T.from[from.from]}
            </small>
          ) : null}
          <div className={styles.acts} data-full="1">
            <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can || !!why} onClick={go} data-testid="fac-build">
              {asks ? T.ask : n.lv === 1 ? T.build : T.up(n.lv)}
            </Button>
          </div>
          {why ? (
            <p className={styles.why} data-testid="fac-why">
              {why}
            </p>
          ) : asks ? (
            <p className={styles.why}>{ET.ask.note}</p>
          ) : null}
        </>
      ) : null}
    </>
  );
}
