"use client";
/** 상태 칸의 걸린 효과 · 장비칸 · 가방(시안 10-9 오른쪽 · W3-①). 다른 사람에게는 가방 · 돈 · 장비의 남은 횟수가 아예 안 와서 그릴 것도 없어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { bagCells, bagPages, canAct, fxLineEnd, fxLines, leftText } from "@/lib/world/bagView";
import { w_item_drop, w_item_unequip } from "@/lib/world/data";
import { BT } from "@/lib/world/textBag";
import { fxText } from "@/lib/world/textEffect";
import { FT } from "@/lib/world/textBattle";
import { TT } from "@/lib/world/textTrade";
import { SPT } from "@/lib/world/textSpar";
import type { BagItem, FaceNews, PlayChar, PlayView } from "@/lib/world/types";
import { Icon } from "@/components/icons/Icon";
import bagCss from "./bag.module.css";
import { FindRow, useFind } from "./BagFind";
import { ClaimBox } from "./ClaimBox";
import { DropManyBar, dropWhy } from "./DropMany";
import { GiveBox, type GiveMode } from "./GiveBox";
import { Picked, type P } from "./Picked";
import styles from "./play.module.css";

/** 걸린 효과 — 수치와 남은 길이까지 모두가 봐요(확정 2026-12-18). 겹친 스킬은 한 줄로 "힘 +6 · 기합 ×3" */
export function Effects({ v, c, now }: { v: PlayView; c: PlayChar; now: number }) {
  if (!c.face.fx.length) return null;
  return (
    <>
      <h3 data-k="sub">{BT.fx}</h3>
      <ul className={`${styles.chips} ${bagCss.fx}`} data-k="chips" data-testid="effects">
        {fxLines(c.face.fx).map(({ key, f, n, all }) => (
          <li key={key} data-up={f.good ? "1" : "0"} data-off={f.on ? undefined : "1"}>
            {BT.fxSay(fxText(f, v.rules), BT.fxFrom(f.from, n), [fxLineEnd({ all }, now), f.on ? "" : BT.fxOff].filter(Boolean).join(" · "))}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Gear({ v, c, room, api, now }: P) {
  const bag = api.bag;
  const can = canAct(v, room, c);
  const at = room?.id ?? "";
  const slots = v.rules.eq.flatMap((e) => Array.from({ length: e.c }, (_, at) => ({ e, at, key: `${e.id}-${at}`, name: e.c > 1 ? `${e.n} ${at + 1}` : e.n })));
  if (!slots.length) return null;
  const off = (i: BagItem) => void api.run(() => w_item_unequip(at, c.id, i.id));
  const one = ({ e, at: n, key, name }: (typeof slots)[number]) => {
    const mine = bag?.worn.find((x) => x.slot === e.id && x.at === n);
    const seen = mine ?? c.face.worn.find((x) => x.slot === e.id && x.at === n);
    // 총기 칸(W8-①)은 닳는 대신 맞는 탄환이 몇 발인지(주인 · GM 쪽에게만 와요)
    const left = mine?.gun ? FT.bag.rounds(mine.gun.have) : mine ? BT.leftOf(leftText(mine, now)) : "";
    const btn = mine && can ? (
      <Button data-k="btn" aria-label={BT.offOf(mine.n)} disabled={api.busy} onClick={() => off(mine)}>
        {BT.off}
      </Button>
    ) : null;
    return e.k === "img" ? (
      <li key={key} className={bagCss.eq} data-k="eq" data-testid="gear-slot">
        <small>{name}</small>
        {seen ? seen.pic ? <CroppedImage img={{ file: seen.pic }} ratio={4 / 3} crop={seen.fit?.crop} className={bagCss.im} /> : <span className={bagCss.im} data-k="im" aria-hidden="true">{[...seen.n][0]}</span> : <span className={bagCss.im} data-k="im" data-empty="1" aria-hidden="true" />}
        <b>{seen?.n ?? BT.empty}</b>
        {left ? <small>{left}</small> : null}
        {btn}
      </li>
    ) : (
      <li key={key} className={bagCss.eqt} data-k="eqt" data-testid="gear-slot">
        <span>{name}</span>
        <span>
          <b>{seen?.n ?? BT.empty}</b> {left ? <small>{left}</small> : null}
        </span>
        {btn}
      </li>
    );
  };
  const txt = slots.filter((x) => x.e.k === "txt");
  const img = slots.filter((x) => x.e.k === "img");
  return (
    <>
      <h3 data-k="sub">{BT.gear}</h3>
      {txt.length ? <ul className={bagCss.txt}>{txt.map(one)}</ul> : null}
      {img.length ? <ul className={bagCss.img}>{img.map(one)}</ul> : null}
    </>
  );
}

export function Bag({ v, c, room, api, now, page, onPage, pick, onPick, onNews }: P & { page: number; onPage: (n: number) => void; pick: string; onPick: (id: string) => void; onNews: (n: FaceNews[]) => void }) {
  const bag = api.bag;
  const [give, setGive] = useState<{ row: string; mode: GiveMode } | null>(null);
  const [claims, setClaims] = useState(false);
  const f = useFind(bag?.bag ?? [], () => onPage(1));
  /** 여러 개 버리기 — null = 끔 */
  const [sel, setSel] = useState<string[] | null>(null);
  if (!bag) return api.failed ? (
    <p className={styles.note}>
      {BT.loadFail} <Button data-k="btn" onClick={api.reload}>{BT.retry}</Button>
    </p>
  ) : null;
  // 찾는 동안에는 맞는 것만(빈칸 없이)
  const show = f.on ? { bag: f.got, max: f.got.length } : bag;
  const pages = bagPages(show);
  const at = Math.min(page, pages);
  const canDrop = canAct(v, room, c);
  const chosen = sel ? undefined : bag.bag.find((x) => x.id === pick);
  const drops = (sel ?? []).flatMap((id) => bag.bag.filter((x) => x.id === id && !dropWhy(x)));
  const flip = (i: BagItem) => (sel ? setSel(sel.includes(i.id) ? sel.filter((x) => x !== i.id) : [...sel, i.id]) : onPick(i.id === pick ? "" : i.id));
  return (
    <>
      <h3 data-k="sub" className={bagCss.head}>
        <span data-testid="bag-count">{BT.bag(bag.used, bag.max)}</span>
        <span data-testid="money">{BT.money(bag.money, bag.coin)}</span>
      </h3>
      {bag.dare ? <p className={bagCss.hint} data-testid="money-dare">{SPT.bagCoin(`${bag.dare.toLocaleString("ko-KR")}${bag.coin}`)}</p> : null}
      {bag.claims.length ? (
        <button type="button" className={bagCss.claimBtn} data-k="claims" onClick={() => setClaims(true)} data-testid="claims-open">
          <Icon name="inbox" size={16} />
          {TT.claims(bag.claims.reduce((n, x) => n + x.c, 0))}
        </button>
      ) : null}
      <FindRow f={f} rows={bag.bag} cats={bag.cats} testId="bag-find" />
      <ul className={bagCss.inv} data-k="inv" data-testid="bag" style={{ counterReset: `slot ${(at - 1) * bagCells(show, 1).length}` }}>
        {(f.on && !f.got.length ? [] : bagCells(show, at)).map((i, k) => (
          <li key={i?.id ?? `e${k}`}>
            {i ? (
              <button type="button" className={bagCss.is} data-k="is" data-rar={i.rar.c} aria-pressed={sel ? sel.includes(i.id) : i.id === pick} disabled={sel !== null && dropWhy(i) !== ""} aria-label={sel ? [BT.many.pick(i.n), dropWhy(i)].filter(Boolean).join(" · ") : BT.slotOf(i.n, i.c)} onClick={() => flip(i)}>
                <b>{i.n}</b>
                <em>{sel && dropWhy(i) ? dropWhy(i) : i.m === "equip" && i.left !== null ? leftText(i, now) : BT.count(i.c)}</em>
              </button>
            ) : (
              <span className={bagCss.is} data-k="is" data-empty="1" aria-hidden="true" />
            )}
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <div className={bagCss.pgr}>
          <Button data-k="btn" aria-label={BT.prev} disabled={at <= 1} onClick={() => onPage(at - 1)}>
            ‹
          </Button>
          <span>{BT.page(at, pages)}</span>
          <Button data-k="btn" aria-label={BT.next} disabled={at >= pages} onClick={() => onPage(at + 1)} data-testid="bag-next">
            ›
          </Button>
        </div>
      ) : null}
      {canDrop && !sel && !chosen && bag.bag.length > 1 ? (
        <Button data-k="btn" className={bagCss.many} disabled={api.busy} onClick={() => (onPick(""), setSel([]))} data-testid="drop-many-open">
          {BT.many.open}
        </Button>
      ) : null}
      {sel && canDrop ? <DropManyBar list={drops} busy={api.busy} onClose={() => setSel(null)} onGo={() => (setSel(null), void api.run(() => w_item_drop(room!.id, c.id, drops.map((x) => ({ id: x.id, n: x.c })), 1), BT.many.did(drops.length)))} /> : null}
      {chosen ? <Picked key={chosen.id} v={v} c={c} room={room} api={api} now={now} i={chosen} onClose={() => onPick("")} onGive={(mode) => setGive({ row: chosen.id, mode })} /> : null}
      {give && room ? <GiveBox v={v} room={room} char={c} init={give} onClose={() => setGive(null)} onNews={onNews} /> : null}
      {claims ? <ClaimBox name={c.name} bag={bag} api={api} can={c.mine && c.body !== "dead" && v.world.status !== "done"} onClose={() => setClaims(false)} /> : null}
    </>
  );
}
