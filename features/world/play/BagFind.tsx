"use client";
/**
 * 아이템 찾기 줄 — [전체 ▾] [이름 찾기] [휴지통] (W9-②-다 · 모양은 2026-12-30 확인 고침). 가방과 공동 창고가 같은 조각을 써요.
 * [전체]를 누르면 아래에 분류가 펼쳐져요. 휴지통은 "골라 버리기"를 켜고 꺼요. 찾는 동안에는 맞는 것만 모아 보여요(빈칸은 빼고)
 */
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { Dropdown, MenuRadio } from "@/components/shell/Dropdown";
import { BT } from "@/lib/world/textBag";
import { WORLD_FIND } from "@/lib/world/limits";
import world from "../world.module.css";
import bagCss from "./bag.module.css";

type Thing = { n: string; cat: string };
export type Find<T> = { q: string; cat: string; /** 찾는 중인가 */ on: boolean; got: T[]; set: (x: { q?: string; cat?: string }) => void };
/** 휴지통 — why = 지금 못 버리는 까닭(보이되 막힘) */
export type Bin = { on: boolean; off?: boolean; why?: string; onFlip: () => void };

/** 고른 분류의 물건이 다 없어지면 [전체]로 봐요 */
export function useFind<T extends Thing>(rows: readonly T[], onChange: () => void): Find<T> {
  const [at, setAt] = useState({ q: "", cat: "" });
  const cat = rows.some((x) => x.cat === at.cat) ? at.cat : "";
  const k = at.q.trim().toLowerCase();
  return { q: at.q, cat, on: k !== "" || cat !== "", got: rows.filter((x) => (!cat || x.cat === cat) && x.n.toLowerCase().includes(k)), set: (x) => (setAt((was) => ({ ...was, ...x })), onChange()) };
}

export function BinButton({ bin, testId }: { bin: Bin; testId: string }) {
  const say = [bin.on ? BT.many.close : BT.many.open, bin.why].filter(Boolean).join(" — ");
  return (
    <button type="button" className={bagCss.bin} data-k="btn" aria-pressed={bin.on} disabled={bin.off || !!bin.why} aria-label={say} title={say} onClick={bin.onFlip} data-testid={testId}>
      <Icon name="trash" size={18} />
    </button>
  );
}

/** cats = 이 세계의 분류 차례(든 것이 있는 분류만 나와요) */
export function FindRow<T extends Thing>({ f, rows, cats, bin, testId }: { f: Find<T>; rows: readonly T[]; cats: readonly string[]; /** 버릴 수 없는 사람(남의 가방)에게는 없음 */ bin?: Bin; testId: string }) {
  const [open, setOpen] = useState(false);
  const row = useRef<HTMLDivElement>(null);
  // 창의 맨 아래에서 펼치면 목록이 안 보여요 — 보일 만큼만 창을 밀어요
  useEffect(() => {
    if (open) row.current?.querySelector('[role="menu"]')?.scrollIntoView({ block: "nearest" });
  }, [open]);
  const has = cats.filter((c) => rows.some((x) => x.cat === c));
  if (!rows.length) return null;
  return (
    <div ref={row} className={bagCss.find} data-testid={testId}>
      <Dropdown
        open={open}
        onOpenChange={setOpen}
        menuLabel={BT.find.cats}
        buttonLabel={`${BT.find.cats}: ${f.cat || BT.find.all}`}
        buttonClassName={bagCss.cat}
        testId={`${testId}-cat`}
        button={
          <>
            <span>{f.cat || BT.find.all}</span>
            <Icon name="chevronDown" size={14} />
          </>
        }
      >
        {["", ...has].map((c) => (
          <MenuRadio key={c} label={c || BT.find.all} sub={BT.find.kinds(c ? rows.filter((x) => x.cat === c).length : rows.length)} checked={c === f.cat} onSelect={() => f.set({ cat: c })} onDone={() => setOpen(false)} />
        ))}
      </Dropdown>
      <input type="search" className={world.input} value={f.q} maxLength={WORLD_FIND.q} placeholder={BT.find.ph} aria-label={BT.find.label} onChange={(e) => f.set({ q: e.target.value })} />
      {bin ? <BinButton bin={bin} testId={`${testId}-bin`} /> : null}
      {f.on ? <p className={world.small} role="status">{f.got.length ? BT.find.got(f.got.length) : BT.find.none}</p> : null}
    </div>
  );
}
