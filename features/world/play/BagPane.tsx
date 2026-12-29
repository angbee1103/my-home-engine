"use client";
/** 상태 칸의 걸린 효과 · 장비칸 · 가방(시안 10-9 오른쪽 · W3-①). 다른 사람에게는 가방 · 돈 · 장비의 남은 횟수가 아예 안 와서 그릴 것도 없어요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { bagCells, bagPages, canAct, doingOf, fxLineEnd, fxLines, leftText } from "@/lib/world/bagView";
import { w_item_drop, w_item_equip, w_item_unequip, w_item_use, w_trade_answer } from "@/lib/world/data";
import { AT } from "@/lib/world/textAil";
import { BT } from "@/lib/world/textBag";
import { fxText } from "@/lib/world/textEffect";
import { BDT } from "@/lib/world/textBody";
import { FT, dmgRange, dmgText } from "@/lib/world/textBattle";
import { QT } from "@/lib/world/textQuest";
import { TT } from "@/lib/world/textTrade";
import { SPT } from "@/lib/world/textSpar";
import type { BagItem, FaceNews, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { Icon } from "@/components/icons/Icon";
import bagCss from "./bag.module.css";
import { ClaimBox } from "./ClaimBox";
import { GiveBox, freeCount, spendCount, type GiveMode } from "./GiveBox";
import styles from "./play.module.css";
import { FitPic } from "../FitPic";
import type { useBag } from "./useBag";

type Api = ReturnType<typeof useBag>;
type P = { v: PlayView; c: PlayChar; room: PlayRoom | null; api: Api; now: number };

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
  if (!bag) return api.failed ? (
    <p className={styles.note}>
      {BT.loadFail} <Button data-k="btn" onClick={api.reload}>{BT.retry}</Button>
    </p>
  ) : null;
  const pages = bagPages(bag);
  const at = Math.min(page, pages);
  const chosen = bag.bag.find((x) => x.id === pick);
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
      <ul className={bagCss.inv} data-k="inv" data-testid="bag" style={{ counterReset: `slot ${(at - 1) * bagCells(bag, 1).length}` }}>
        {bagCells(bag, at).map((i, k) => (
          <li key={i?.id ?? `e${k}`}>
            {i ? (
              <button type="button" className={bagCss.is} data-k="is" data-rar={i.rar.c} aria-pressed={i.id === pick} aria-label={BT.slotOf(i.n, i.c)} onClick={() => onPick(i.id === pick ? "" : i.id)}>
                <b>{i.n}</b>
                <em>{i.m === "equip" && i.left !== null ? leftText(i, now) : BT.count(i.c)}</em>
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
      {chosen ? <Picked key={chosen.id} v={v} c={c} room={room} api={api} now={now} i={chosen} onClose={() => onPick("")} onGive={(mode) => setGive({ row: chosen.id, mode })} /> : null}
      {give && room ? <GiveBox v={v} room={room} char={c} init={give} onClose={() => setGive(null)} onNews={onNews} /> : null}
      {claims ? <ClaimBox name={c.name} bag={bag} api={api} can={c.mine && c.body !== "dead" && v.world.status !== "done"} onClose={() => setClaims(false)} /> : null}
    </>
  );
}

/** 총 · 탄환의 설명(W8-① · 확정 2026-12-25 시안) */
function Arms({ i }: { i: BagItem }) {
  const rows: [string, string][] = i.gun
    ? [[FT.bag.fits, FT.bag.fitsNow(i.gun.ammo.join(" · "), i.gun.have)], [FT.bag.hit, FT.bag.hitNote(dmgText(i.gun.hit))]]
    : [[FT.bag.dmg, dmgRange(i.ammo!.dmg)], [FT.bag.guns, i.ammo!.guns.join(" · ") || FT.bag.none]];
  return (
    <dl className={bagCss.arms} data-testid="arms">
      {rows.map(([k, x]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{x}</dd>
        </div>
      ))}
    </dl>
  );
}

function Picked({ v, c, room, api, now, i, onClose, onGive }: P & { i: BagItem; onClose: () => void; onGive: (mode: GiveMode) => void }) {
  const [ask, setAsk] = useState<"" | "drop" | "who">("");
  const [n, setN] = useState(1);
  const todo = doingOf(v, room, c, i);
  const at = room?.id ?? "";
  const eq = v.rules.eq.find((e) => e.id === i.slot);
  const worn = api.bag?.worn.filter((x) => x.slot === i.slot) ?? [];
  const old = eq && worn.length >= eq.c ? worn.find((x) => x.at === 0) : undefined;
  const here = (room?.chars ?? []).flatMap((id) => v.chars.filter((x) => x.id === id && !x.gone && (i.mut ? x.body === "mutated" : (x.body === "dead") === !!i.back)));
  const spend = (to: string | null) => {
    setAsk("");
    void api.run(() => w_item_use(at, c.id, i.id, to));
  };
  const go = () => {
    if (todo.kind === "wear") void api.run(() => w_item_equip(at, c.id, i.id, null));
    else if (i.aim) setAsk("who");
    else spend(null);
  };
  const free = freeCount(i);
  const cnt = Math.min(n, free);
  // 주기 · 교환은 쓰기와 같은 자리(그 방에 든 살아 있는 내 캐릭터)에서 · 주고받을 수 없는 물건이면 버튼 대신 까닭만
  const canMove = canAct(v, room, c);
  const mine = api.bag?.trades.filter((t) => t.row === i.id) ?? [];
  return (
    <section className={bagCss.pick} data-k="pick" role="region" aria-label={BT.picked} data-testid="picked">
      {/* 이름 오른쪽에 [✕]를 묶어 두고, 분류 · 희귀도 · 개수는 이름 아래 줄로(이름이 길어도 [✕]가 안 밀려요 — 고침 2026-12-18) */}
      <header>
        <b>{i.n}</b>
        <button type="button" className={styles.ib} aria-label={BT.close} onClick={onClose}>
          ✕
        </button>
        <span className={bagCss.tags}>
          {[i.cat, i.rar.n, i.m === "equip" ? leftText(i, now) : BT.count(i.c)].filter(Boolean).map((t) => (
            <span key={t} className={styles.chip}>
              {t}
            </span>
          ))}
        </span>
      </header>
      {i.pic ? <FitPic file={i.pic} max={200} alt={i.n} /> : null}
      {i.d ? <p>{i.d}</p> : null}
      {i.gun || i.ammo ? <Arms i={i} /> : null}
      {ask === "who" ? (
        <div className={bagCss.ask}>
          <p>{i.back ? (here.length ? AT.revive.whom : FT.act.noDown) : i.mut ? (here.length ? BDT.whom : BDT.noMut) : BT.who}</p>
          <div className={styles.people} data-k="seg">
            {here.map((x) => (
              <button key={x.id} type="button" disabled={api.busy} onClick={() => spend(x.id)}>
                {x.id === c.id ? BT.whoMe(x.name) : x.name}
              </button>
            ))}
          </div>
          <Button data-k="btn" onClick={() => setAsk("")}>
            {BT.cancel}
          </Button>
        </div>
      ) : ask === "drop" ? (
        <div className={bagCss.ask}>
          <p>{BT.dropAsk(i.n)}</p>
          {free > 1 ? (
            <div className={bagCss.step}>
              <Button data-k="btn" aria-label={BT.less} disabled={cnt <= 1} onClick={() => setN(cnt - 1)}>
                −
              </Button>
              <b>{BT.count(cnt)}</b>
              <Button data-k="btn" aria-label={BT.more} disabled={cnt >= free} onClick={() => setN(cnt + 1)}>
                +
              </Button>
            </div>
          ) : null}
          <div className={bagCss.acts}>
            <Button
              data-k="btn"
              disabled={api.busy}
              data-testid="drop-go"
              onClick={() => {
                setAsk("");
                void api.run(() => w_item_drop(at, c.id, i.id, cnt), BT.dropped(i.n, cnt));
              }}
            >
              {BT.drop}
            </Button>
            <Button data-k="btn" onClick={() => setAsk("")}>
              {BT.cancel}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {todo.kind ? (
            <Button data-k="btn pri" className={bagCss.main} tone="solid" disabled={api.busy || todo.why !== null || spendCount(i) < 1} onClick={go} data-testid="item-go">
              {todo.kind === "use" ? BT.use : old ? BT.swap(old.n) : i.m === "gun" ? FT.bag.wear : BT.wear}
            </Button>
          ) : null}
          {(canMove && i.give) || todo.drop ? (
            <div className={bagCss.acts}>
              {canMove && i.give ? (
                <>
                  <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => onGive("give")} data-testid="item-give">
                    {TT.give}
                  </Button>
                  <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => onGive("trade")} data-testid="item-trade">
                    {TT.trade}
                  </Button>
                </>
              ) : null}
              {todo.drop ? (
                <Button data-k="btn" disabled={api.busy || free < 1} onClick={() => setAsk("drop")} data-testid="item-drop">
                  {BT.drop}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      {todo.why ? <p className={bagCss.hint}>{todo.why}</p> : null}
      {c.mine && !i.give ? <p className={bagCss.hint}>{TT.noGive}</p> : null}
      {i.quest ? <p className={bagCss.hint} data-testid="quest-lock">{QT.bag.lock(i.quest, i.questBy)}</p> : null}
      {i.held ? (
        <div className={bagCss.held} data-testid="held">
          <p className={bagCss.hint}>{TT.heldNote(i.held, mine.reduce((n, t) => n + t.c, 0))}</p>
          {c.mine
            ? mine.map((t) => (
                <Button key={t.id} data-k="btn" disabled={api.busy} onClick={() => void api.run(() => w_trade_answer(t.line, "cancel", null), TT.canceled)} data-testid="held-cancel">
                  {TT.heldCancel(t.to)}
                </Button>
              ))
            : null}
        </div>
      ) : null}
    </section>
  );
}
