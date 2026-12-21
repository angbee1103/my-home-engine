"use client";

/**
 * [4 내보내기] (시안 9-7 t4) — 권 나누기 · 샘플 · 설정 묶음(나만 보는 것 — D3 5-4 · 문 book_presets_*) · 처음 설정으로 되돌리기.
 * 설정 묶음 지우기는 D4 3-1 나(묻기 → 화면에서 숨김 → 알림 + [되돌리기] → 알림이 사라질 때 진짜로 지움).
 */

import { useState } from "react";
import { useDelete } from "@/components/common/delete/DeleteProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import type { BookPlan } from "@/lib/book/plan";
import { pickSettings } from "@/lib/book/settings";
import { BOOK_PRESETS, BOOK_SAMPLE, BOOK_SPLIT } from "@/lib/config/limits";
import { book_preset_delete, book_preset_save, book_presets_mine, type BookPreset } from "@/lib/data";
import { useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { EXPORT } from "@/lib/text/book";
import { Group, Step, stepper, Tog } from "./controls";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

export function TabExport({ api, plan, onSample }: { api: BookApi; plan: BookPlan; onSample: () => void }) {
  const { s: st, set } = api;
  const toast = useToast();
  const guard = useSaveGuard();
  const del = useDelete();
  const refresh = useRefreshDoors();
  const q = useDoor<BookPreset[]>("book_presets_mine", [], () => book_presets_mine());
  const [hidden, setHidden] = useState<string[]>([]);
  const [name, setName] = useState("");
  const list = (q.data?.ok ? q.data.data : []).filter((p) => !hidden.includes(p.id));

  const save = async () => {
    const n = name.trim();
    if (!n) return;
    const r = await guard(() => book_preset_save({ name: n, settings: pickSettings(st) }));
    if (!r) return;
    if (!r.ok) return void toast.show(r.error === "blocked" ? EXPORT.full : EXPORT.saveFail);
    setName("");
    await refresh();
    toast.show(EXPORT.saved(r.data.name));
  };

  const load = (p: BookPreset) => {
    const noFont = p.settings.font === "custom" && !api.custom;
    api.replace(noFont ? { ...p.settings, font: "gowun-batang" } : p.settings);
    toast.show(noFont ? EXPORT.loadedNoFont(p.name) : EXPORT.loaded(p.name));
  };

  return (
    <div className={s.tabBody}>
      <Group title={EXPORT.split}>
        <Tog on={st.split} onToggle={() => set({ split: !st.split })} label={EXPORT.split} help={EXPORT.splitHelp} />
        {st.split && (
          <>
            <Step label={EXPORT.maxP} value={EXPORT.pages(st.max_p)} {...stepper(st.max_p, BOOK_SPLIT.step, BOOK_SPLIT.min, BOOK_SPLIT.max, (n) => set({ max_p: n }))} />
            <p className={s.help}>{EXPORT.splitNote}</p>
            <ul className={s.vols} data-testid="book-vols">
              {plan.volumes.map((v) => (
                <li key={v.no}>
                  <span>
                    {v.name} · {v.range}
                  </span>
                  <b>{EXPORT.pages(v.total)}</b>
                </li>
              ))}
            </ul>
          </>
        )}
      </Group>
      <Group title={EXPORT.sample} help={EXPORT.sampleHelp}>
        <Step label={EXPORT.sampleFrom} value={EXPORT.pages(api.sampleN)} {...stepper(api.sampleN, BOOK_SAMPLE.step, BOOK_SAMPLE.min, BOOK_SAMPLE.max, api.setSampleN)} />
        <div className={s.row2}>
          <button type="button" className={s.pb} onClick={onSample}>
            {`앞 ${api.sampleN}쪽 샘플 뽑기`}
          </button>
        </div>
      </Group>
      <Group title={EXPORT.presets} help={EXPORT.presetsHelp}>
        {list.length ? (
          <ul className={s.presets} data-testid="book-presets">
            {list.map((p) => (
              <li key={p.id}>
                <b>{p.name}</b>
                <button type="button" className={s.pb} onClick={() => load(p)}>
                  {EXPORT.load}
                </button>
                <button
                  type="button"
                  className={s.pb}
                  aria-label={`${p.name} ${EXPORT.del}`}
                  onClick={(e) =>
                    del.ask({
                      kind: "soft",
                      verb: "지우기",
                      anchor: e.currentTarget,
                      question: EXPORT.delAsk(p.name),
                      doneText: EXPORT.delDone,
                      hide: () => setHidden((h) => [...h, p.id]),
                      unhide: () => setHidden((h) => h.filter((x) => x !== p.id)),
                      commit: () => book_preset_delete(p.id),
                      after: () => void refresh(),
                    })
                  }
                >
                  {EXPORT.del}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className={s.help}>{EXPORT.presetsNone}</p>
        )}
        <div className={s.saveRow}>
          <input value={name} maxLength={BOOK_PRESETS.name} placeholder={EXPORT.namePh} aria-label={EXPORT.name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void save()} />
          <button type="button" className={s.pb} data-solid disabled={!name.trim()} onClick={() => void save()}>
            {EXPORT.save}
          </button>
        </div>
        <p className={s.help}>{EXPORT.saveHelp}</p>
      </Group>
      <div className={s.row2}>
        <button
          type="button"
          className={s.pb}
          onClick={() => {
            api.reset();
            toast.show(EXPORT.resetDone);
          }}
        >
          {EXPORT.reset}
        </button>
      </div>
    </div>
  );
}
