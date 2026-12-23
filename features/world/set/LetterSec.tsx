"use client";
/**
 * 세계 설정 › 시스템 › 편지 · 통신(W7-③ · 시안 World-Set "편지" "통신" · D11-W7-3 3장 · 4장). 저장을 눌러야 돼요(다른 칸과 같은 저장 줄).
 * - 편지: 도착 시간(바로 · N분 뒤 · 다음 시간대 · 보내는 사람이 정함) · 물건 넣기 허용.
 * - 통신: 수단 이름 · 쓰는 때(언제나 · 아이템 · 장소끼리) · 보내기 제한 · 받는 방의 연출. 아이템 · 장소는 이 세계의 목록에서만 골라요(마지막 검사는 서버).
 */
import { Toggle } from "@/features/admin/home/parts";
import { useDoor } from "@/lib/data/useDoor";
import { COMM_FX, COMM_LIM, COMM_USE, type CommSet } from "@/lib/world/comms";
import { w_items, w_places } from "@/lib/world/data";
import { LETTER_WHEN, type LetterSet } from "@/lib/world/letters";
import { COMM, LETTER } from "@/lib/world/limits";
import { CMT, LT } from "@/lib/world/textLetter";
import type { WorldDetail } from "@/lib/world/types";
import { PickName } from "../PickName";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import type { WorldDraft } from "./useWorldDraft";

const L = LT.set;
const C = CMT.set;

export function LetterSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const x = f.letterSet;
  const up = (o: Partial<LetterSet>) => put({ letterSet: { ...x, ...o } });
  return (
    <>
      {!f.sys.letter ? <p className={styles.small}>{L.off}</p> : null}
      <p className={set.lab}>{L.when}</p>
      <Segs label={L.when} items={LETTER_WHEN.map((k) => [k, L.whenName[k]] as const)} value={x.when} onPick={(when) => up({ when })} off={(k) => k === "tz" && !f.tzOn && x.when !== "tz"} testId="set-letter-when" />
      <p className={styles.small} data-testid="set-letter-note">
        {L.whenNote[x.when]}
      </p>
      {!f.tzOn ? <p className={styles.small}>{L.tzOff}</p> : null}
      {x.when === "min" ? <Step label={L.m} value={x.m} min={LETTER.min.min} max={LETTER.min.max} step={LETTER.min.step} unit={L.min} onChange={(m) => up({ m })} testId="set-letter-m" /> : null}
      <Toggle on={x.att} label={L.att} sub={L.attSub} onChange={(att) => up({ att })} testId="set-letter-att" />
      {errors.letterSet ? <p className={styles.err}>{errors.letterSet}</p> : null}
      <p className={styles.small}>{L.note}</p>
    </>
  );
}

export function CommSub({ dr, d }: { dr: WorldDraft; d: WorldDetail }) {
  const { now: f, set: put, errors } = dr;
  const x = f.commSet;
  const up = (o: Partial<CommSet>) => put({ commSet: { ...x, ...o } });
  const items = useDoor("w_items", [d.id], () => w_items(d.id));
  const all = items.data?.ok ? items.data.data.items : [];
  const spots = useDoor("w_places", [d.id, null], () => w_places(d.id, null), x.use === "place", true);
  const places = spots.data?.ok && spots.data.data.on ? spots.data.data.open : [];
  const itemOf = (label: string, value: string, onPick: (id: string) => void) => <PickName label={label} value={value} options={all.map((o) => ({ id: o.id, n: o.n, sub: o.cat }))} onPick={onPick} />;
  return (
    <>
      {!f.sys.comm ? <p className={styles.small}>{C.off}</p> : null}
      <label className={set.lab} htmlFor="set-comm-n">
        {C.n}
      </label>
      <input id="set-comm-n" className={styles.input} value={x.n} maxLength={COMM.name} placeholder={C.nPh} aria-invalid={!x.n.trim() || undefined} onChange={(e) => up({ n: e.target.value })} data-testid="set-comm-n" />
      <p className={set.lab}>{C.use}</p>
      <Segs label={C.use} items={COMM_USE.map((k) => [k, C.useName[k]] as const)} value={x.use} onPick={(use) => up({ use })} testId="set-comm-use" />
      <p className={styles.small}>{C.useNote[x.use]}</p>
      {x.use === "item" ? <div data-testid="set-comm-item">{itemOf(C.item, x.item, (item) => up({ item }))}</div> : null}
      {x.use === "place" ? (
        places.length ? (
          <div className={styles.segs} role="group" aria-label={C.pl} data-testid="set-comm-pl">
            {places.map((p) => {
              // 그사이 지워진 장소는 고칠 때 같이 빠져요
              const on = x.pl.includes(p.id);
              return (
                <button key={p.id} type="button" aria-pressed={on} disabled={!on && x.pl.length >= COMM.places} onClick={() => up({ pl: [...x.pl.filter((y) => y !== p.id && places.some((o) => o.id === y)), ...(on ? [] : [p.id])] })}>
                  {p.name}
                </button>
              );
            })}
          </div>
        ) : (
          <p className={styles.small}>{spots.isPending ? "…" : C.plNone}</p>
        )
      ) : null}
      <p className={styles.small}>{C.turn}</p>
      <p className={set.lab}>{C.lim}</p>
      <Segs label={C.lim} items={COMM_LIM.map((k) => [k, C.limName[k]] as const)} value={x.lim} onPick={(lim) => up({ lim })} testId="set-comm-lim" />
      <p className={styles.small}>{C.limNote[x.lim]}</p>
      {x.lim === "day" ? <Step label={C.day} value={x.day} min={COMM.day.min} max={COMM.day.max} unit={C.dayU} onChange={(day) => up({ day })} testId="set-comm-day" /> : null}
      {x.lim === "coin" ? <Step label={C.coin} value={x.coin} min={COMM.coin.min} max={COMM.coin.max} unit={f.shop.coin} onChange={(coin) => up({ coin })} testId="set-comm-coin" /> : null}
      {x.lim === "bat" ? <div data-testid="set-comm-bat">{itemOf(C.bat, x.bat, (bat) => up({ bat }))}</div> : null}
      <p className={set.lab}>{C.fx}</p>
      <Segs label={C.fx} items={COMM_FX.map((k) => [k, C.fxName[k]] as const)} value={x.fx} onPick={(fx) => up({ fx })} testId="set-comm-fx" />
      <p className={styles.small}>{C.fxNote[x.fx]}</p>
      {errors.commSet ? (
        <p className={styles.err} data-testid="set-comm-err">
          {errors.commSet}
        </p>
      ) : null}
    </>
  );
}
