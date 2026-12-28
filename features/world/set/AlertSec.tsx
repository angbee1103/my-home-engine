"use client";
/** 세계 설정 › 알림 · 권한(W9-① · 시안 11-1 여덟째 구역) — 알림 기본값 여덟 · 권한표(정해져 있어서 보기만 · 저장하는 것 없음) */
import { Toggle } from "@/features/admin/home/parts";
import { W_AL } from "@/lib/world/keys";
import { ST } from "@/lib/world/textSet";
import world from "../world.module.css";
import css from "./skin.module.css";
import type { WorldDraft } from "./useWorldDraft";

export function AlSub({ dr }: { dr: WorldDraft }) {
  const { al } = dr.now;
  const T = ST.al;
  return (
    <>
      <h3>{T.head}</h3>
      <p className={world.small}>{T.note}</p>
      {W_AL.map((k) => (
        <Toggle key={k} on={al[k]} label={T.names[k][0]} sub={T.names[k][1] || T.sub} onChange={(on) => dr.set({ al: { ...al, [k]: on } })} testId={`set-al-${k}`} />
      ))}
    </>
  );
}

export function PermSub({ dr }: { dr: WorldDraft }) {
  const { spec, allow_copy } = dr.now;
  const T = ST.perm;
  const R = T.rows;
  const rows: [string, string, string, string][] = [
    [R.story, T.yes, T.no, T.no],
    [R.room, T.yes, T.yes, T.no],
    [R.manage, T.yes, T.maker, T.no],
    [R.mine, T.yes, T.day, T.no],
    [R.others, T.yes, T.no, T.no],
    [R.approve, T.yes, T.no, T.no],
    [R.copy, T.yes, allow_copy ? T.copyOn : T.copyOff, T.no],
    [R.file, T.yes, T.no, T.no],
    [R.book, T.yes, T.yes, T.no],
    [R.read, T.readAll, T.readRoom, T.spec[spec]],
    [R.owner, T.gmOnly, T.no, T.no],
  ];
  return (
    <>
      <h3>{T.head}</h3>
      <p className={world.small}>{T.note}</p>
      <table className={css.perm} data-testid="set-perm">
        <thead>
          <tr>
            {T.cols.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([what, ...cells]) => (
            <tr key={what}>
              <th scope="row">{what}</th>
              {cells.map((c, i) => (
                <td key={i} data-no={c.startsWith(T.no) || undefined}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
