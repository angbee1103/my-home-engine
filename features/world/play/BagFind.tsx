"use client";
/** 아이템 찾기 — 이름 + 분류(W9-②-다 · D11-W9-2 3-5 1번 · 2번). 가방과 공동 창고가 같은 조각을 써요. 찾는 동안에는 맞는 것만 모아 보여요(빈칸은 빼고) */
import { useState } from "react";
import { BT } from "@/lib/world/textBag";
import { WORLD_FIND } from "@/lib/world/limits";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";

type Thing = { n: string; cat: string };
export type Find<T> = { q: string; cat: string; /** 찾는 중인가 */ on: boolean; got: T[]; set: (x: { q?: string; cat?: string }) => void };

/** 고른 분류의 물건이 다 없어지면 [전체]로 봐요 */
export function useFind<T extends Thing>(rows: readonly T[], onChange: () => void): Find<T> {
  const [at, setAt] = useState({ q: "", cat: "" });
  const cat = rows.some((x) => x.cat === at.cat) ? at.cat : "";
  const k = at.q.trim().toLowerCase();
  return { q: at.q, cat, on: k !== "" || cat !== "", got: rows.filter((x) => (!cat || x.cat === cat) && x.n.toLowerCase().includes(k)), set: (x) => (setAt((was) => ({ ...was, ...x })), onChange()) };
}

/** cats = 이 세계의 분류 차례(든 것이 있는 분류만 단추로 나와요 — 빈 단추를 안 늘리게) */
export function FindRow<T extends Thing>({ f, rows, cats, testId }: { f: Find<T>; rows: readonly T[]; cats: readonly string[]; testId: string }) {
  const has = cats.filter((c) => rows.some((x) => x.cat === c));
  if (!rows.length) return null;
  return (
    <div className={bagCss.find} data-testid={testId}>
      <input type="search" className={world.input} value={f.q} maxLength={WORLD_FIND.q} placeholder={BT.find.label} aria-label={BT.find.label} onChange={(e) => f.set({ q: e.target.value })} />
      {has.length > 1 ? (
        <div className={`${styles.seg} ${bagCss.cats}`} data-k="seg" role="group" aria-label={BT.find.cats}>
          {["", ...has].map((c) => (
            <button key={c} type="button" aria-pressed={c === f.cat} onClick={() => f.set({ cat: c })}>
              {c || BT.find.all}
            </button>
          ))}
        </div>
      ) : null}
      {f.on ? <p className={world.small} role="status">{f.got.length ? BT.find.got(f.got.length) : BT.find.none}</p> : null}
    </div>
  );
}
