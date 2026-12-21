"use client";

/** [2 글 · 색] (시안 9-7 t2) — 색 · 읽는 모양 · 잡담 · 주사위 카드 · 넣을 것 · 글꼴(+ 내 글꼴 올리기) · 글자(크기 · 줄 간격 · 다른 종류 줄 사이 · 같은 종류 줄 사이) · 정렬 · 쪽 번호 */

import { useRef } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { BOOK_FAMILY } from "@/lib/book/fonts";
import { BOOK_TEXT } from "@/lib/config/limits";
import { BOOK_FONT_KEYS, LOG_DICE_CARDS, READ_ALIGNS } from "@/lib/config/keys";
import { FONT_LABEL, TEXT } from "@/lib/text/book";
import { Group, Seg, Step, stepper, Tog } from "./controls";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

export function TabText({ api }: { api: BookApi }) {
  const { s: st, set } = api;
  const toast = useToast();
  const file = useRef<HTMLInputElement>(null);
  return (
    <div className={s.tabBody}>
      <Group title={TEXT.color} help={st.color === "bw" ? TEXT.colorBw : TEXT.colorRgb}>
        <Seg value={st.color} options={(["color", "bw"] as const).map((k) => [k, TEXT.colors[k]] as const)} onPick={(k) => set({ color: k })} />
      </Group>
      <Group title={TEXT.read}>
        <Seg value={st.read} options={(["script", "novel"] as const).map((k) => [k, TEXT.reads[k]] as const)} onPick={(k) => set({ read: k })} />
      </Group>
      <Group title={TEXT.chat}>
        <Seg value={st.chat} options={(["drop", "keep"] as const).map((k) => [k, TEXT.chats[k]] as const)} onPick={(k) => set({ chat: k })} />
      </Group>
      <Group title={TEXT.dice} help={TEXT.diceHelp}>
        <Seg value={st.dice} options={LOG_DICE_CARDS.map((k) => [k, TEXT.dices[k]] as const)} onPick={(k) => set({ dice: k })} />
      </Group>
      <Group title={TEXT.include}>
        <Tog on={st.stat} onToggle={() => set({ stat: !st.stat })} label={TEXT.stat} />
        <Tog on={st.head} onToggle={() => set({ head: !st.head })} label={TEXT.head} />
      </Group>
      <Group title={TEXT.font} help={TEXT.upFontHelp}>
        <div className={s.fonts} role="group" aria-label={TEXT.font}>
          {BOOK_FONT_KEYS.filter((k) => k !== "custom" || api.custom).map((k) => (
            <button
              key={k}
              type="button"
              className={s.fontBtn}
              aria-pressed={st.font === k}
              onClick={() => set({ font: k })}
              style={{ fontFamily: k === "custom" ? '"Book Upload", var(--font-serif)' : `"${BOOK_FAMILY[k as Exclude<typeof k, "custom">]}", var(--font-sans)` }}
            >
              <b>{k === "custom" ? (api.custom?.name ?? FONT_LABEL.custom) : FONT_LABEL[k]}</b>
              <em data-no={k === "custom" || undefined}>{k === "custom" ? TEXT.licNo : TEXT.lic}</em>
            </button>
          ))}
        </div>
        <div className={s.row2}>
          <button type="button" className={s.pb} onClick={() => file.current?.click()}>
            {TEXT.upFont}
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept=".ttf,.otf,.woff,font/ttf,font/otf,font/woff"
            aria-label={TEXT.upFont}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) toast.show(await api.addFont(f));
            }}
          />
        </div>
      </Group>
      <Group title={TEXT.textSize}>
        <Step label={TEXT.pt} value={`${st.pt}pt`} {...stepper(st.pt, BOOK_TEXT.pt.step, BOOK_TEXT.pt.min, BOOK_TEXT.pt.max, (n) => set({ pt: n }))} />
        <Step label={TEXT.lh} value={st.lh.toFixed(1)} {...stepper(st.lh, BOOK_TEXT.lh.step, BOOK_TEXT.lh.min, BOOK_TEXT.lh.max, (n) => set({ lh: n }))} />
        <Step label={TEXT.gap} value={st.gap.toFixed(1)} {...stepper(st.gap, BOOK_TEXT.gap.step, BOOK_TEXT.gap.min, BOOK_TEXT.gap.max, (n) => set({ gap: n }))} />
        <Step label={TEXT.same} value={st.same.toFixed(1)} {...stepper(st.same, BOOK_TEXT.same.step, BOOK_TEXT.same.min, BOOK_TEXT.same.max, (n) => set({ same: n }))} />
        <p className={s.help}>{TEXT.gapHelp}</p>
        <p className={s.help}>{TEXT.sameHelp}</p>
      </Group>
      <Group title={TEXT.align} help={TEXT.alignHelp}>
        <Seg value={st.align} options={READ_ALIGNS.map((k) => [k, TEXT.aligns[k]] as const)} onPick={(k) => set({ align: k })} />
      </Group>
      <Group title={TEXT.pno}>
        <Seg value={st.pno} options={(["center", "outer", "none"] as const).map((k) => [k, TEXT.pnos[k]] as const)} onPick={(k) => set({ pno: k })} />
      </Group>
    </div>
  );
}
