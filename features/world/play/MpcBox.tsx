"use client";
/**
 * MPC 창(W6-① · 시안 World-Play `NPC` 창 · D11-W6-1 6장) — 대화 · 사기 · 팔기 · 선물 탭.
 * - 머리: MPC 이름 · 지금 대사 · 탭 · "캐릭터 · 화폐 · 가방 a/b" · (호감도를 쓰면) 내 호감도와 단계 막대.
 * - 사기: [사기] → 개수 − + (1 ~ 20 · 돈 · 재고 안에서) → 합계 · [N개 사기] · 취소 / 팔기 · 선물: 한 줄에 [1개 팔기] · [1개 주기].
 * - 값 · 재고 · 호감도는 늘 서버가 셈한 것을 그대로 그려요. 사고팔면 서버의 답(새 겉)으로 바꿔요(실패하면 까닭을 띄우고 다시 받아요).
 * - 좋아하는 · 싫어하는 선물 · 단계 기준 수치는 이 창에 오지 않아요(Y90).
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import type { Result } from "@/lib/data/types";
import { useDoor } from "@/lib/data/useDoor";
import { QT } from "@/lib/world/textQuest";
import { w_edu, w_learn_seen, w_gift, w_mpc, w_shop_buy, w_shop_sell } from "@/lib/world/data";
import { SHOP } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { MT, type MpcTab } from "@/lib/world/textMpc";
import type { MpcDone, MpcSay, MpcView, PlayRoom, PlayView } from "@/lib/world/types";
import { Face } from "../char/parts";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import { QuestWindow } from "./QuestParts";

type Props = { v: PlayView; room: PlayRoom; mpc: string; tab: MpcTab; char: string | null; onClose: () => void; /** 퀘스트를 받거나 완료한 뒤 대화방의 줄을 새로 */ onDone?: () => void };

export function MpcBox({ room, mpc, tab: tab0, char: char0, onClose, onDone }: Props) {
  const [char, setChar] = useState<string | null>(char0);
  const q = useDoor("w_mpc", [room.id, mpc, char], () => w_mpc(room.id, mpc, char), true, true);
  const client = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<MpcTab>(tab0);
  const [line, setLine] = useState<MpcSay | null>(null);
  const [busy, setBusy] = useState(false);
  const v: MpcView | null = q.data?.ok ? q.data.data : null;
  const failed = !q.isPending && q.data !== undefined && !q.data.ok;
  const now = v ? (v.tabs.includes(tab) ? tab : "talk") : tab;
  const me = v?.me ?? null;
  // 배울 곳(W10-①-가) — 교육 칸을 열면 서버에 한 번 알려요(무엇을 봤는지는 서버가 다시 봐요)
  const learner = now === "edu" && v?.edu.length ? me?.char : undefined;
  useEffect(() => {
    if (learner) void w_learn_seen(room.id, learner, mpc).catch(() => undefined);
  }, [learner, room.id, mpc]);
  // 지금 대사의 표정 — 없으면 기본 그림
  const said = line ?? v?.lines[0];
  const look = said?.pic ? said : v;

  /** 사고팔기 · 선물 — 서버의 새 겉을 그대로 넣어요 */
  const run = async (job: () => Promise<Result<MpcDone>>, done: string): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const r = await job().catch(() => null);
    setBusy(false);
    if (r?.ok && !r.data.settled) {
      client.setQueriesData({ predicate: (x) => x.queryKey[2] === "w_mpc" && x.queryKey[3] === room.id && x.queryKey[4] === mpc }, { ok: true, data: r.data.view });
      if (r.data.said) setLine(r.data.said); // 방금 한 일에 대한 대사
      // 가방 칸도 새로(상태 칸 · 주기 창)
      void client.invalidateQueries({ predicate: (x) => x.queryKey[2] === "w_bag" });
      toast.show(done);
      return true;
    }
    if (!r?.ok) toast.show(whyText(r && !r.ok ? r.reason : undefined, MT.win.fail));
    await q.refetch();
    return false;
  };

  const talk = () => {
    if (!v?.lines.length) return;
    const others = v.lines.filter((x) => x.t !== (line ?? v.lines[0])?.t);
    const pool = others.length ? others : v.lines;
    setLine(pool[Math.floor(Math.random() * pool.length)]!);
  };

  return (
    <Dialog open onClose={onClose} title={v?.name ?? MT.win.loading} testId="mpc-box">
      {!v ? (
        <p className={world.small}>{failed ? whyText(q.data && !q.data.ok ? q.data.reason : undefined, MT.win.fail) : MT.win.loading}</p>
      ) : (
        <div className={bagCss.mpc} data-k="mpc">
          <div className={bagCss.npl} data-k="npl">
            {look?.pic ? <Face name={v.name} pic={{ file: look.pic, crop: look.fit?.crop }} /> : null}
            <b>{v.name}</b>
            <p data-testid="mpc-line">{(line ?? v.lines[0])?.t ?? MT.win.noLine}</p>
          </div>
          <div className={styles.people} data-k="seg" role="group" aria-label={MT.win.tabList}>
            {v.tabs.map((t) => (
              <button key={t} type="button" aria-pressed={t === now} onClick={() => setTab(t)} data-testid={`mpc-tab-${t}`}>
                {MT.win.tabs[t]}
              </button>
            ))}
          </div>
          {v.chars.length > 1 ? (
            <div className={styles.people} data-k="seg" role="group" aria-label={MT.win.pick}>
              {v.chars.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.id === me?.char} onClick={() => setChar(c.id)}>
                  {c.name}
                </button>
              ))}
            </div>
          ) : null}
          {me ? (
            <p className={world.small} data-testid="mpc-who">
              {MT.win.who(me.name, me.money, v.coin, me.used, me.max || null)}
            </p>
          ) : (
            <p className={world.small}>{MT.card.gm}</p>
          )}
          {me?.favor ? (
            <div className={bagCss.aff} data-k="aff" data-testid="mpc-aff">
              <span>
                {MT.win.aff(me.name, me.favor.n, me.favor.stage)}
                {me.pct ? ` · ${MT.win.pct(me.pct)}` : ""}
                {me.favor.top ? ` · ${MT.win.top}` : ""}
              </span>
              <div className={bagCss.abar} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={me.favor.bar} aria-label={MT.win.aff(me.name, me.favor.n, me.favor.stage)}>
                <i style={{ width: `${me.favor.bar}%` }} />
              </div>
            </div>
          ) : null}

          {now === "talk" ? (
            <div className={bagCss.acts}>
              <Button data-k="btn" disabled={v.lines.length < 2 && (!line || line.t === v.lines[0]?.t)} onClick={talk} data-testid="mpc-more">
                {MT.win.more}
              </Button>
            </div>
          ) : null}

          {now === "buy" ? <BuyList v={v} busy={busy || !v.can} onBuy={(item, n, name) => run(() => w_shop_buy(room.id, mpc, me!.char, item, n), MT.win.bought(name, n))} /> : null}

          {now === "sell" ? (
            v.sell.length ? (
              <ul className={bagCss.gl} data-k="gl" data-testid="mpc-sell">
                {v.sell.map((x) => (
                  <li key={x.row}>
                    <span>
                      <b>{x.n}</b>
                      <small>×{x.count}</small>
                    </span>
                    <span className={bagCss.pr}>{MT.win.price(x.price, v.coin, x.price)}</span>
                    <Button data-k="btn" disabled={busy || !v.can} onClick={() => void run(() => w_shop_sell(room.id, mpc, me!.char, x.row), MT.win.sold(x.n))} aria-label={`${x.n} ${MT.win.sell1}`}>
                      {MT.win.sell1}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className={world.small}>{MT.win.sellNone}</p>
            )
          ) : null}

          {now === "gift" ? (
            <>
              <p className={world.small}>{MT.win.giftNote}</p>
              {v.gift.length ? (
                <ul className={bagCss.gl} data-k="gl" data-testid="mpc-gift">
                  {v.gift.map((x) => (
                    <li key={x.row}>
                      <span>
                        <b>{x.n}</b>
                        <small>×{x.count}</small>
                      </span>
                      <Button data-k="btn" disabled={busy || !v.can} onClick={() => void run(() => w_gift(room.id, mpc, me!.char, x.row), MT.win.gave(x.n))} aria-label={`${x.n} ${MT.win.gift1}`}>
                        {MT.win.gift1}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={world.small}>{MT.win.giftNone}</p>
              )}
            </>
          ) : null}

          {now === "quest" ? <QuestWindow key={me?.char ?? ""} room={room.id} char={me?.char ?? null} can={v.can} quests={v.quests} none={QT.mpc.questNone} onDone={onDone} /> : null}

          {now === "edu" ? (
            <>
              <p className={world.small}>{QT.mpc.eduNote}</p>
              {v.edu.length ? (
                <ul className={bagCss.gl} data-k="gl" data-testid="mpc-edu">
                  {v.edu.map((x) => (
                    <li key={x.id}>
                      <span>
                        <b>{x.n}</b>
                        {x.say ? <small>{x.say}</small> : null}
                        <small>
                          {x.up} · {QT.mpc.left(x.left, x.day)}
                        </small>
                        {x.roll ? <small>{x.roll}</small> : null}
                        {x.why ? <small data-testid="edu-why">{x.why}</small> : null}
                      </span>
                      <span className={bagCss.pr}>{x.price}</span>
                      <Button data-k="btn" disabled={busy || !v.can || x.why !== null} onClick={() => void run(() => w_edu(room.id, mpc, me!.char, x.id), QT.mpc.took(x.n))} aria-label={`${x.n} ${QT.mpc.take}`} data-testid="edu-go">
                        {QT.mpc.take}
                      </Button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className={world.small}>{QT.mpc.eduNone}</p>
              )}
            </>
          ) : null}

          <p className={world.small}>{v.can ? MT.win.note : MT.win.watch}</p>
        </div>
      )}
    </Dialog>
  );
}

/** 파는 물건 — [사기]를 누른 줄에만 개수 고르기가 펼쳐져요(한 번에 하나) */
function BuyList({ v, busy, onBuy }: { v: MpcView; busy: boolean; onBuy: (item: string, n: number, name: string) => Promise<boolean> }) {
  const [open, setOpen] = useState<{ item: string; n: number } | null>(null);
  if (!v.buy.length) return <p className={world.small}>{MT.win.buyNone}</p>;
  const money = v.me?.money ?? 0;
  return (
    <ul className={bagCss.gl} data-k="gl" data-testid="mpc-buy">
      {v.buy.map((x) => {
        const on = open?.item === x.item;
        const n = on ? open!.n : 1;
        // 한 번에 살 수 있는 끝: 1 ~ 20 · 돈 · 재고
        const max = Math.max(1, Math.min(SHOP.buy.max, x.price > 0 ? Math.floor(money / x.price) : SHOP.buy.max, x.left ?? SHOP.buy.max));
        const out = x.left === 0;
        return (
          <li key={x.item} data-on={on ? "1" : undefined}>
            <span>
              <b>{x.n}</b>
              <small>
                {x.d}
                {x.left !== null ? ` · ${out ? MT.win.soldOut : MT.win.stock[x.k === "day" ? "day" : "n"](x.left)}` : ""}
              </small>
            </span>
            <span className={bagCss.pr}>{MT.win.price(x.price, v.coin, x.base)}</span>
            {!on ? (
              <Button data-k="btn" disabled={busy || out || money < x.price} onClick={() => setOpen({ item: x.item, n: 1 })} aria-label={`${x.n} ${MT.win.buy}`} data-testid="mpc-buy-open">
                {MT.win.buy}
              </Button>
            ) : (
              <div className={bagCss.bq} data-k="bq">
                <div className={bagCss.step}>
                  <Button data-k="btn" aria-label={MT.win.less} disabled={n <= 1} onClick={() => setOpen({ item: x.item, n: n - 1 })}>
                    −
                  </Button>
                  <b data-testid="mpc-buy-n">{MT.win.count(n)}</b>
                  <Button data-k="btn" aria-label={MT.win.moreOne} disabled={n >= max} onClick={() => setOpen({ item: x.item, n: n + 1 })}>
                    +
                  </Button>
                </div>
                <span className={bagCss.pr}>{MT.win.total(x.price * n, v.coin)}</span>
                <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void onBuy(x.item, n, x.n).then((ok) => ok && setOpen(null))} data-testid="mpc-buy-go">
                  {MT.win.go(n)}
                </Button>
                <Button data-k="btn" onClick={() => setOpen(null)}>
                  {MT.win.cancel}
                </Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
