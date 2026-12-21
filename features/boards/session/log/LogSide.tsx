"use client";

/**
 * 로그 보기의 옆 칸(PC) · 아래 창(폰) 속 — 찾기 · 목차 · 등장인물(F14 · 시안 9-3 · 9-4 · 고침 2026-12-04).
 * 보기 설정은 여기 없어요 — 쓴 사람이 가져올 때 〈처음 보일 모습〉에서 정해요(D5 7-7). 등장인물은 세로 목록(이름색 표시 없음).
 * `Seg`(고르기 단추 줄)는 가져오기의 〈처음 보일 모습〉 창이 같이 써요.
 */

import { useId } from "react";
import { Icon } from "@/components/icons/Icon";
import type { LogSpeaker } from "@/lib/data/log";
import { ROLE_LABEL, VIEW } from "@/lib/text/log";
import { Face } from "./LogItems";
import type { Chapter } from "./useLogItems";
import s from "./logView.module.css";

export function FindBox({ q, onQ, onNext, hits }: { q: string; onQ: (v: string) => void; onNext: () => void; hits: number }) {
  return (
    <>
      <div className={s.srch}>
        <Icon name="search" size={14} />
        <input
          value={q}
          onChange={(e) => onQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              onNext();
            }
          }}
          placeholder={VIEW.find}
          aria-label={VIEW.find}
          type="search"
        />
        <button type="button" onClick={onNext} disabled={!q.trim()}>
          {VIEW.next}
        </button>
      </div>
      {q.trim() ? (
        <span className={s.hitn} role="status">
          {VIEW.hits(hits)}
        </span>
      ) : null}
    </>
  );
}

export function TocList({ chapters, current, onGo }: { chapters: Chapter[]; current: string | null; onGo: (id: string) => void }) {
  return (
    <>
      <span className={s.lb}>{VIEW.toc}</span>
      {chapters.length ? (
        <ol className={s.tocList}>
          {chapters.map((c) => (
            <li key={c.id}>
              <button type="button" data-on={current === c.id || undefined} aria-current={current === c.id ? "location" : undefined} onClick={() => onGo(c.id)}>
                {c.title || " "}
                <small>{VIEW.lines(c.n)}</small>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className={s.note}>{VIEW.noChapter}</p>
      )}
    </>
  );
}

/** 등장인물 — 얼굴 · 이름 · 역할 세로 목록(잡담 화자는 빼요) */
export function CastList({ speakers }: { speakers: LogSpeaker[] }) {
  const cast = speakers.filter((p) => p.role !== "pl");
  if (!cast.length) return null;
  return (
    <>
      <span className={s.lb}>{VIEW.cast}</span>
      <ul className={s.castList} data-testid="log-cast">
        {cast.map((p) => (
          <li key={p.name}>
            <Face sp={p} name={p.name} size={28} />
            <span>{p.name}</span>
            <i>{ROLE_LABEL[p.role]}</i>
          </li>
        ))}
      </ul>
    </>
  );
}

/** inline = 이름을 왼쪽에 · 단추를 오른쪽에(창 안에서 세로 자리를 아껴요) */
type SegProps<T extends string> = { label: string; value: T; options: Record<T, string>; onPick: (v: T) => void; inline?: boolean };
export function Seg<T extends string>({ label, value, options, onPick, inline }: SegProps<T>) {
  const id = useId();
  return (
    <div className={s.opt} data-inline={inline || undefined}>
      <p id={id}>{label}</p>
      <div className={s.segs} role="group" aria-labelledby={id}>
        {(Object.keys(options) as T[]).map((k) => (
          <button key={k} type="button" className={s.sg} aria-pressed={value === k} onClick={() => onPick(k)}>
            {options[k]}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * 숫자 한 칸 — [기본] + [−] 값 [+](요청 2026-12-04 "아주 넓게 · 넓게 말고 진짜 수치로").
 * value = null이면 기본(def를 보여 줌) · 기본에서 −/+를 누르면 def에서 한 걸음.
 */
type NumProps = { label: string; value: number | null; def: number; min: number; max: number; step: number; defLabel: string; onPick: (v: number | null) => void; help?: string; inline?: boolean };
export function NumSeg({ label, value, def, min, max, step, defLabel, onPick, help, inline }: NumProps) {
  const id = useId();
  const cur = value ?? def;
  const r = (n: number) => Math.round(n * 100) / 100;
  return (
    <div className={s.opt} data-inline={inline || undefined}>
      <p id={id}>{label}</p>
      <div className={s.segs} role="group" aria-labelledby={id}>
        <button type="button" className={s.sg} aria-pressed={value === null} onClick={() => onPick(null)}>
          {defLabel}
        </button>
        <button type="button" className={s.sg} aria-label={`${label} 줄이기`} disabled={cur <= min + 1e-9} onClick={() => onPick(r(Math.max(min, cur - step)))}>
          −
        </button>
        <b className={s.num} aria-live="polite" data-def={value === null || undefined}>
          {cur.toFixed(1)}
        </b>
        <button type="button" className={s.sg} aria-label={`${label} 늘리기`} disabled={cur >= max - 1e-9} onClick={() => onPick(r(Math.min(max, cur + step)))}>
          +
        </button>
      </div>
      {help ? <small className={s.optHelp}>{help}</small> : null}
    </div>
  );
}
