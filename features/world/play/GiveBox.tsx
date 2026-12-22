"use client";
/**
 * 주기 · 교환 창(시안 10-9의 [+] › 주기·교환 · 고른 아이템 칸의 [주기] [교환] · W3-②).
 * 물건을 아직 안 골랐으면 말하는 캐릭터의 가방 목록부터(쪽 넘기기), 고른 뒤에는 누구에게 · 몇 개 · (교환이면) 받고 싶은 것.
 * - 주기 = 같은 방의 살아 있는 다른 캐릭터(내 다른 캐릭터도) · 교환 = 다른 사람의 캐릭터만(시안 roomMates).
 * - 주고받을 수 없는 물건 · 다 잠긴 물건은 고를 수 없게 그려요. 마지막 답은 늘 서버예요(받는 쪽 가방 · 잠김 · 그사이 바뀐 것).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { w_give, w_trade_offer } from "@/lib/world/data";
import { BAG, TRADE } from "@/lib/world/limits";
import { QT } from "@/lib/world/textQuest";
import { TT } from "@/lib/world/textTrade";
import { BT } from "@/lib/world/textBag";
import type { BagItem, FaceNews, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import { useBag } from "./useBag";

export type GiveMode = "give" | "trade";
/** 버리거나 넘길 수 있는 개수 — 교환이 잠근 것 · 퀘스트가 잠근 것(W6-②) 빼고. 쓰기 · 장착은 spendCount를 봐요(퀘스트가 잠가도 쓸 수 있어요) */
export const freeCount = (i: BagItem): number => Math.max(0, i.c - i.held - i.quest);
export const spendCount = (i: BagItem): number => Math.max(0, i.c - i.held);
/** 이 방에서 받을 수 있는 캐릭터 — 주기 = 살아 있는 다른 캐릭터 · 교환 = 그 가운데 다른 사람의 것 */
export const takersOf = (v: PlayView, room: PlayRoom, me: string, mode: GiveMode): PlayChar[] =>
  room.chars.flatMap((id) => v.chars.filter((c) => c.id === id && c.id !== me && !c.gone && c.body !== "dead" && (mode === "give" || !c.mine)));

const PAGE = 8;
type Props = { v: PlayView; room: PlayRoom; char: PlayChar; init: { row: string; mode: GiveMode } | null; onClose: () => void; onNews: (n: FaceNews[]) => void };

export function GiveBox({ v, room, char, init, onClose, onNews }: Props) {
  const api = useBag(char.id, true, 0, onNews);
  const [pick, setPick] = useState(init);
  const [page, setPage] = useState(1);
  const bag = api.bag;
  const item = pick && bag ? bag.bag.find((x) => x.id === pick.row) : undefined;
  return (
    <Dialog open onClose={onClose} title={item ? (pick!.mode === "trade" ? TT.tradeTitle : TT.giveTitle) : TT.bagOf(char.name)} keepOnOutside={!!item} testId="give-box">
      {!bag ? (
        <p className={world.small}>{api.failed ? BT.loadFail : "…"}</p>
      ) : item ? (
        <Form v={v} room={room} char={char} item={item} mode={pick!.mode} busy={api.busy} onBack={init ? onClose : () => setPick(null)} run={api.run} onDone={onClose} />
      ) : (
        <List bag={bag.bag} page={page} onPage={setPage} onPick={(row, mode) => setPick({ row, mode })} />
      )}
    </Dialog>
  );
}

function List({ bag, page, onPage, onPick }: { bag: BagItem[]; page: number; onPage: (n: number) => void; onPick: (row: string, mode: GiveMode) => void }) {
  const pages = Math.max(1, Math.ceil(bag.length / PAGE));
  const at = Math.min(page, pages);
  if (!bag.length) return <p className={world.small}>{TT.bagEmpty}</p>;
  return (
    <>
      <p className={world.small}>{TT.bagNote}</p>
      <ul className={bagCss.gl} data-k="gl" data-testid="give-list">
        {bag.slice((at - 1) * PAGE, at * PAGE).map((i) => {
          const free = freeCount(i);
          const no = !i.give || free < 1;
          return (
            <li key={i.id}>
              <span>
                <b>{i.n}</b>
                <small>
                  {BT.count(i.c)}
                  {i.held ? ` · ${TT.held(i.held)}` : ""}
                  {i.quest ? ` · ${QT.bag.short(i.quest)}` : ""}
                  {!i.give ? ` · ${TT.noGive}` : ""}
                </small>
              </span>
              <Button data-k="btn" disabled={no} onClick={() => onPick(i.id, "give")} aria-label={`${i.n} ${TT.give}`}>
                {TT.give}
              </Button>
              <Button data-k="btn" disabled={no} onClick={() => onPick(i.id, "trade")} aria-label={`${i.n} ${TT.trade}`}>
                {TT.trade}
              </Button>
            </li>
          );
        })}
      </ul>
      {pages > 1 ? (
        <div className={bagCss.pgr}>
          <Button data-k="btn" aria-label={BT.prev} disabled={at <= 1} onClick={() => onPage(at - 1)}>
            ‹
          </Button>
          <span>{BT.page(at, pages)}</span>
          <Button data-k="btn" aria-label={BT.next} disabled={at >= pages} onClick={() => onPage(at + 1)}>
            ›
          </Button>
        </div>
      ) : null}
    </>
  );
}

type FormProps = {
  v: PlayView; room: PlayRoom; char: PlayChar; item: BagItem; mode: GiveMode; busy: boolean;
  onBack: () => void; onDone: () => void; run: ReturnType<typeof useBag>["run"];
};
function Form({ v, room, char, item, mode, busy, onBack, onDone, run }: FormProps) {
  const takers = takersOf(v, room, char.id, mode);
  const [to, setTo] = useState(takers[0]?.id ?? "");
  const [n, setN] = useState(1);
  const [want, setWant] = useState("");
  const free = freeCount(item);
  const cnt = Math.max(1, Math.min(n, free));
  const who = takers.find((c) => c.id === to);
  const go = async () => {
    if (!who) return;
    const ok =
      mode === "give"
        ? await run(() => w_give(room.id, char.id, item.id, who.id, cnt), TT.gave(who.name, item.n, cnt))
        : await run(() => w_trade_offer(room.id, char.id, item.id, who.id, cnt, want.trim()), TT.offered(who.name));
    if (ok) onDone();
  };
  return (
    <div className={bagCss.gf} data-k="gf" data-testid="give-form">
      <p>
        <b>{TT.movable(item.n, free)}</b>
      </p>
      {!takers.length ? (
        <p className={world.small}>{mode === "give" ? TT.noOne : TT.noOther}</p>
      ) : (
        <>
          <h3 className={styles.sub}>{mode === "give" ? TT.to : TT.toTrade}</h3>
          <div className={styles.people} data-k="seg" role="group" aria-label={mode === "give" ? TT.to : TT.toTrade}>
            {takers.map((c) => (
              <button key={c.id} type="button" aria-pressed={c.id === to} onClick={() => setTo(c.id)}>
                {c.name}
              </button>
            ))}
          </div>
          {free > 1 ? (
            <>
              <h3 className={styles.sub}>{TT.count}</h3>
              <div className={bagCss.step}>
                <Button data-k="btn" aria-label={BT.less} disabled={cnt <= 1} onClick={() => setN(cnt - 1)}>
                  −
                </Button>
                <b data-testid="give-n">{BT.count(cnt)}</b>
                <Button data-k="btn" aria-label={BT.more} disabled={cnt >= free || cnt >= BAG.safe} onClick={() => setN(cnt + 1)}>
                  +
                </Button>
              </div>
            </>
          ) : null}
          {mode === "trade" ? (
            <>
              <h3 className={styles.sub}>{TT.want}</h3>
              <input className={world.input} value={want} maxLength={TRADE.want} placeholder={TT.wantPh} aria-label={TT.want} onChange={(e) => setWant(e.target.value)} data-testid="trade-want" />
            </>
          ) : null}
          <p className={world.small}>{mode === "give" ? TT.giveNote : TT.tradeNote}</p>
        </>
      )}
      <div className={bagCss.acts}>
        <Button data-k="btn pri" tone="solid" disabled={busy || !who || free < 1} onClick={() => void go()} data-testid="give-go">
          {mode === "give" ? TT.giveGo(who?.name ?? "") : TT.tradeGo}
        </Button>
        <Button data-k="btn" onClick={onBack}>
          {TT.cancel}
        </Button>
      </div>
    </div>
  );
}
