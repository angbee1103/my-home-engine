"use client";
/** GM 화면의 오른쪽 미리보기 칸이 같이 쓰는 부품(시안 11-1 · 11-3 `zspv`) — 줄 · 막대 · 말하는 칸 */
import type { ReactNode } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { Shot } from "@/lib/world/fit";
import { WT } from "@/lib/world/text";
import gm from "./gm.module.css";

export function Pv({ where, children, testId, wide }: { where: string; children: ReactNode; testId: string; wide?: boolean }) {
  return (
    <aside className={gm.pv} data-wide={wide ? "1" : undefined} aria-label={WT.set.preview} data-testid={testId}>
      <h2 className={gm.pvh}>
        {WT.set.preview} · {where}
      </h2>
      {children}
    </aside>
  );
}
export type KvRow = readonly [k: string, v: string];
export function Kv({ rows }: { rows: readonly KvRow[] }) {
  return (
    <dl className={gm.kv}>
      {rows.map(([k, v], i) => (
        <div key={`${k}${i}`}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}
/** 막대 한 줄 — pct는 0 ~ 100 */
export function Meter({ n, v, pct }: { n: string; v: string; pct: number }) {
  return (
    <div className={gm.meter}>
      <b>{n}</b>
      <span aria-hidden="true">
        <i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
      </span>
      <em>{v}</em>
    </div>
  );
}
/** 대화창에 나올 모습 */
export function SayBox({ who, text, pic, fit, when }: { who: string; text: string; /** 말하는 사람의 그림 · 맞춤 */ pic?: string; fit?: Shot; /** 언제의 대사인지(MPC의 반응) */ when?: string }) {
  return (
    <div className={gm.say} data-testid="pv-say">
      {pic ? <CroppedImage img={{ file: pic }} ratio={1} crop={fit?.crop} alt="" className={gm.sayPic} /> : <span aria-hidden="true">{[...who][0] ?? "?"}</span>}
      <div>
        <b>{who}</b>
        {when ? <small>{when}</small> : null}
        <p>{text}</p>
      </div>
    </div>
  );
}
