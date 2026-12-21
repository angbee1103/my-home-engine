"use client";

/** 오른쪽 책 정보 + 점검표(F15 · 시안 9-7 .sum) — 폰은 설정 아래. "고쳐 줘" 단추를 누르면 그 값으로 바뀌어요. */

import type { CheckRow } from "@/lib/book/checks";
import type { BookPlan } from "@/lib/book/plan";
import type { BookSettings } from "@/lib/book/settings";
import { INFO, SIZE } from "@/lib/text/book";
import type { BookApi } from "./useBook";
import s from "./book.module.css";

const f1 = (v: number) => String(Math.round(v * 10) / 10);
export const estMb = (pages: number) => (0.9 + pages * 0.02).toFixed(1);

export function Aside({ api, plan, st, checks, nErr, nWarn, chapters }: { api: BookApi; plan: BookPlan; st: BookSettings; checks: CheckRow[]; nErr: number; nWarn: number; chapters: number }) {
  const v0 = plan.volumes[0]!;
  const rows: [string, string][] = [
    [INFO.size, `${SIZE.sizes[st.size]} · ${f1(plan.W)}×${f1(plan.H)}mm`],
    [INFO.pages, `${plan.volumes.length > 1 ? plan.volumes.map((v) => v.total).join(" · ") : v0.total}쪽${plan.volumes.length > 1 ? ` ${INFO.vols(plan.volumes.length)}` : ""}`],
    [INFO.chaps, `${chapters}개`],
    [INFO.spine, st.cov_mode === "merge" ? INFO.spineMerge : st.bind === "saddle" ? INFO.spineNone : `${f1(plan.spine)}mm`],
    [INFO.est, `${estMb(plan.maxPages)}MB`],
  ];
  return (
    <aside className={s.sum} aria-label={INFO.head}>
      <div>
        <span className={s.lb}>{INFO.head}</span>
        <dl className={s.info} data-testid="book-info">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt>{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
      <div>
        <span className={s.lb} data-testid="book-check-head">
          {INFO.checks(nErr, nWarn)}
        </span>
        <ul className={s.checks} data-testid="book-checks">
          {checks.map((c, i) => (
            <li key={i} data-cls={c.cls}>
              <i aria-label={INFO.marks[c.cls]}>{{ ok: "✓", info: "i", warn: "!", err: "×" }[c.cls]}</i>
              <div>
                {c.t}
                {c.d ? <small>{c.d}</small> : null}
                {c.fix ? (
                  <button
                    type="button"
                    className={s.fix}
                    onClick={() => {
                      const f = c.fix!;
                      if (f.set) api.set(f.set);
                      if (f.piece) api.setPiece(f.piece.k, f.piece.patch);
                    }}
                  >
                    {c.fix.label}
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
