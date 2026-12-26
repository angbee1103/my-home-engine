"use client";
/**
 * 상태 칸의 변이 · 광기 증상(W8-②-나 · 시안 World-Cards "몸 상태" · D11-W8-2 1-3 · 1-4) — 이름 · 남은 유예와 길이 · 그동안의 효과. 세계 안을 읽는 사람 모두가 같은 것을 봐요.
 * 누르는 것은 없어요: 변이를 푸는 것은 가방의 물건 · 스킬, 변이 전투는 대화창의 + 메뉴예요.
 */
import type { PlayChar } from "@/lib/world/types";
import { BDT } from "@/lib/world/textBody";
import css from "./battle.module.css";

const T = BDT.box;

export function BodyBox({ c, men, now }: { c: PlayChar; /** 정신력의 표시 이름 */ men: string; now: number }) {
  const { mut, mads } = c.face;
  return (
    <>
      {mut && c.body !== "dead" ? (
        <>
          <h3 data-k="sub">{T.mut}</h3>
          <ul className={css.ails} data-testid="mut">
            <li data-k="ail">
              <b>{mut.n}</b>
              <small data-testid="mut-left">{T.left(Date.parse(mut.until) - now)}</small>
              {mut.eff ? <p>{mut.eff}</p> : null}
              <p>{T.note}</p>
            </li>
          </ul>
        </>
      ) : null}
      {mads?.length ? (
        <>
          <h3 data-k="sub">{T.mad}</h3>
          <ul className={css.ails} data-testid="mads">
            {mads.map((m) => (
              <li key={m.id} data-k="ail">
                <b>{m.n}</b>
                <small>{m.left !== null ? T.turn(m.left) : m.until ? T.hour(Date.parse(m.until) - now) : T.cure(men)}</small>
                {m.t ? <p>{m.t}</p> : null}
                {m.eff ? <p>{m.eff}</p> : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
