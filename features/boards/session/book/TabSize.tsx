"use client";

/** [1 판형 · 여백] (시안 9-7 t1) — 판형 · 내지 여백 · 재단 여백 · 보조선 · 출력 방식 · 제본 · 종이 */

import { BOOK_MARGINS, BOOK_SIZES } from "@/lib/config/limits";
import { BOOK_PAPER_KEYS, BOOK_SIZE_KEYS } from "@/lib/config/keys";
import { marginPreset, pageSize, paperMm } from "@/lib/book/settings";
import { PAPER_LABEL, SIZE } from "@/lib/text/book";
import { Group, Seg, Step, stepper, Tog } from "./controls";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

export function TabSize({ api }: { api: BookApi }) {
  const { s: st, set } = api;
  const { W, H } = pageSize(st);
  const C = BOOK_SIZES.custom;
  const mg = (k: "m_in" | "m_out" | "m_top" | "m_bot", label: string) => (
    <Step key={k} label={label} value={SIZE.mm(st[k])} {...stepper(st[k], BOOK_MARGINS.step, BOOK_MARGINS.min, BOOK_MARGINS.max, (n) => set({ [k]: n }))} />
  );
  const num = (v: string, lo: number, hi: number, d: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n > 0 ? Math.max(lo, Math.min(hi, n)) : d;
  };
  return (
    <div className={s.tabBody}>
      <Group title={SIZE.size}>
        <Seg
          value={st.size}
          options={BOOK_SIZE_KEYS.map((k) => [k, SIZE.sizes[k]] as const)}
          onPick={(k) => set(k === "custom" ? { size: k, w: W, h: H } : { size: k, w: BOOK_SIZES[k].w, h: BOOK_SIZES[k].h })}
        />
        {st.size === "custom" && (
          <div className={s.row2}>
            <label className={s.num}>
              {SIZE.w}
              <input type="number" inputMode="numeric" min={C.wMin} max={C.wMax} defaultValue={st.w} key={`w${st.w}`} onBlur={(e) => set({ w: num(e.target.value, C.wMin, C.wMax, st.w) })} />
            </label>
            <label className={s.num}>
              {SIZE.h}
              <input type="number" inputMode="numeric" min={C.hMin} max={C.hMax} defaultValue={st.h} key={`h${st.h}`} onBlur={(e) => set({ h: num(e.target.value, C.hMin, C.hMax, st.h) })} />
            </label>
          </div>
        )}
        <p className={s.help}>{SIZE.now(W, H)}</p>
      </Group>
      <Group title={SIZE.margin} help={SIZE.marginHelp}>
        <Seg
          value={marginPreset(st)}
          options={(["narrow", "normal", "wide"] as const).map((k) => [k, SIZE.margins[k]] as const)}
          onPick={(k) => {
            const m = BOOK_MARGINS[k];
            set({ m_in: m.in, m_out: m.out, m_top: m.top, m_bot: m.bot });
          }}
        />
        {mg("m_in", SIZE.mIn)}
        {mg("m_out", SIZE.mOut)}
        {mg("m_top", SIZE.mTop)}
        {mg("m_bot", SIZE.mBot)}
      </Group>
      <Group title={SIZE.bleed} help={SIZE.bleedHelp}>
        <Seg value={st.bleed} options={([0, 3, 5] as const).map((k) => [k, SIZE.bleeds[k]!] as const)} onPick={(k) => set({ bleed: k })} />
      </Group>
      <Group title={SIZE.guides}>
        <Tog on={st.marks} onToggle={() => set({ marks: !st.marks })} label={SIZE.marks} help={SIZE.marksHelp} />
        <Tog on={st.safe} onToggle={() => set({ safe: !st.safe })} label={SIZE.safe} help={SIZE.safeHelp} />
      </Group>
      <Group title={SIZE.out} help={SIZE.outHelp}>
        <Seg value={st.out} options={(["single", "spread"] as const).map((k) => [k, SIZE.outs[k]] as const)} onPick={(k) => set({ out: k })} />
      </Group>
      <Group title={SIZE.bind}>
        <Seg value={st.bind} options={(["perfect", "saddle"] as const).map((k) => [k, SIZE.binds[k]] as const)} onPick={(k) => set({ bind: k })} />
      </Group>
      {st.bind !== "saddle" && (
        <Group title={SIZE.paper} help={SIZE.paperNote(paperMm(st.paper))}>
          <Seg value={st.paper} options={BOOK_PAPER_KEYS.map((k) => [k, PAPER_LABEL[k]] as const)} onPick={(k) => set({ paper: k })} />
        </Group>
      )}
    </div>
  );
}
