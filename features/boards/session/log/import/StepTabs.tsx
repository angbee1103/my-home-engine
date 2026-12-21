"use client";

/**
 * 가져오기 2단계 — 탭 · 줄 거르기(시안 9-5 · 9-6 ②).
 * 탭(묶음)마다 본문 / 잡담 / 빼기 + 줄 정리 켜고 끄기. 줄 수는 지금 고른 것으로 바로 다시 세요.
 */

import type { Tidy } from "@/lib/log/build";
import type { GroupPick } from "@/lib/log/raw";
import { S2 } from "@/lib/text/log";
import type { ImportApi } from "./useImport";
import s from "./import.module.css";

export function StepTabs({ api }: { api: ImportApi }) {
  const c = api.built.counts;
  const roll20 = api.from === "roll20";
  const rows: { k: keyof Tidy; n: number | null }[] = [
    { k: "stat", n: c.stat },
    { k: "dice", n: c.dice },
    { k: "kp", n: c.kp },
    { k: "pl", n: c.pl },
    { k: "dot", n: c.dot },
    ...(roll20 ? [{ k: "follow" as const, n: null }] : []),
  ];
  return (
    <div className={s.stepBody}>
      <div>
        <h3>{S2.head}</h3>
        <p className={s.help}>{S2.help}</p>
      </div>
      <div>
        {api.groupList.map((g) => (
          <div key={g.label} className={s.tab}>
            <div className={s.tabName}>
              <b>{g.label}</b>
              <span>{g.hint}</span>
            </div>
            <span className={s.tabN}>{S2.n(g.n)}</span>
            <div className={s.segs} role="group" aria-label={g.label}>
              {(Object.keys(S2.picks) as GroupPick[]).map((k) => (
                <button key={k} type="button" className={s.sg} aria-pressed={g.pick === k} onClick={() => api.setGroup(g.label, k)}>
                  {S2.picks[k]}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div>
        <span className={s.lb}>{S2.tidy}</span>
        {rows.map((r) => (
          <button key={r.k} type="button" className={s.tg} aria-pressed={api.tidy[r.k]} onClick={() => api.setTidy(r.k, !api.tidy[r.k])}>
            <span className={s.bx} aria-hidden>
              {api.tidy[r.k] ? "✓" : ""}
            </span>
            <span className={s.tgText}>{S2.rows[r.k]}</span>
            <small>{r.n === null ? S2.auto : S2.n(r.n)}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
