"use client";

/**
 * 로그 줄 그리기(F14 · 시안 9-3 · 9-4) — 대본형(얼굴 · 이름 · 역할 · 같은 사람 연속이면 얼굴 생략 · 나레이션은 이름 없이) /
 * 소설형(명조 · 들여쓰기 · 대사는 이름 작게 + 왼쪽 색선). 주사위 카드 넷(미니멀 · 한 줄 · HUD · 네온 — 배경색 없이 배치가 다름) ·
 * 상태 칩 · 판정 안내 줄 · 구분선 · 받은 자료 · 엔딩 · 잡담(넣기 · 접기 · 빼기).
 * 모든 글은 글자로만 그려요(로그 파일에서 온 글이라 — 링크 · 서식 없음).
 */

import type { CSSProperties } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { LogLine, LogSpeaker } from "@/lib/data/log";
import { ROLE_LABEL, VIEW } from "@/lib/text/log";
import type { Item } from "./useLogItems";
import s from "./logView.module.css";

const shown = (sp: LogSpeaker | null) => (sp && sp.role !== "pl" && sp.role !== "doc" ? ROLE_LABEL[sp.role] : "");

/** 얼굴 동그라미 — 그림이 없으면 이름 첫 글자 */
export function Face({ sp, name, size }: { sp: LogSpeaker | null; name: string; size?: number }) {
  const color = sp?.color ?? "#888888";
  const st = { "--c": color, ...(size ? { width: size, height: size } : {}) } as CSSProperties;
  if (sp?.face) {
    return (
      <span className={s.face} style={st} aria-hidden>
        <CroppedImage img={sp.face.img} ratio={1} crop={sp.face.crop} className={s.faceImg} />
      </span>
    );
  }
  return (
    <span className={s.face} style={st} data-ini aria-hidden>
      {[...name.replace(/[()\s]/g, "")][0] ?? "?"}
    </span>
  );
}

function DiceCard({ line, sp }: { line: LogLine; sp: LogSpeaker | null }) {
  const d = line.dice!;
  const t = d.target;
  const zones =
    t !== null && t > 0
      ? `linear-gradient(90deg,var(--r-ex) 0 ${Math.floor(t / 5)}%,var(--r-hd) ${Math.floor(t / 5)}% ${Math.floor(t / 2)}%,var(--r-ok) ${Math.floor(t / 2)}% ${t}%,color-mix(in srgb,var(--tx) 18%,transparent) ${t}% 95%,var(--r-fb) 95%)`
      : undefined;
  const pos = `${Math.min(100, Math.max(0, d.value ?? 0))}%`;
  return (
    <div className={s.rw}>
      <div className={s.dc} data-grade={d.grade} style={{ "--zones": zones, "--pos": pos } as CSSProperties}>
        <b className={s.v}>{d.value ?? "-"}</b>
        <div className={s.dh}>
          <b>{d.skill || d.expr || "굴림"}</b>
          <span>{[line.who || sp?.name, d.expr].filter(Boolean).join(" · ")}</span>
        </div>
        {d.result ? <span className={s.res}>{d.result}</span> : null}
        {t !== null && t > 0 ? (
          <>
            <div className={s.barWrap}>
              <div className={s.bar}>
                <em />
              </div>
            </div>
            <div className={s.tg}>
              <span>{VIEW.target(t)}</span>
              <span>{VIEW.hard(Math.floor(t / 2))}</span>
              <span>{VIEW.extreme(Math.floor(t / 5))}</span>
            </div>
          </>
        ) : null}
        {d.dice.length ? (
          <div className={s.dice}>
            {d.dice.map((v, i) => (
              <span key={i}>{v}</span>
            ))}
          </div>
        ) : null}
        {d.dmg !== null ? (
          <div className={s.dmg}>
            {VIEW.dmg} <b>{d.dmg}</b>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function Chat({ who, text, hit, id, k }: { who: string; text: string; hit: boolean; id?: string; k?: boolean }) {
  return (
    <div className={s.chat} data-hit={hit || undefined} id={id} data-k={k ? "chat" : undefined}>
      <b>{who}</b>
      <span className={s.ct}>{text}</span>
    </div>
  );
}

export function LogItems({ items, mode, open, onFold }: { items: Item[]; mode: "script" | "novel"; open: Record<string, boolean>; onFold: (id: string) => void }) {
  const novel = mode === "novel";
  return (
    <div className={novel ? s.nv : s.sc}>
      {items.map((it) => {
        switch (it.t) {
          case "chap":
            return (
              <div key={it.id} id={it.id} className={s.chap} data-chap data-k="chap">
                <b>{it.title || " "}</b>
                <span>{VIEW.chapterNo(it.no)}</span>
              </div>
            );
          case "narr":
            return (
              <p key={it.id} id={it.id} className={s.narr} data-k="narr" data-hit={it.hit || undefined}>
                {it.text}
              </p>
            );
          case "say": {
            const color = it.sp?.color ?? "#888888";
            if (novel)
              return (
                <div key={it.id} id={it.id} className={s.say} data-k="say" data-cont={it.cont || undefined} data-hit={it.hit || undefined} style={{ "--c": color } as CSSProperties}>
                  {!it.cont && <span className={s.nm}>{it.who}</span>}
                  {it.text}
                </div>
              );
            return (
              <div key={it.id} id={it.id} className={s.say} data-k="say" data-cont={it.cont || undefined} data-hit={it.hit || undefined} style={{ "--c": color } as CSSProperties}>
                {it.cont ? <span className={s.facePad} aria-hidden /> : <Face sp={it.sp} name={it.who} />}
                <div>
                  {!it.cont && (
                    <div className={s.nm}>
                      {it.who}
                      {shown(it.sp) ? <i>{shown(it.sp)}</i> : null}
                    </div>
                  )}
                  <div className={s.tx}>{it.text}</div>
                </div>
              </div>
            );
          }
          case "dice":
            return (
              <div key={it.id} id={it.id} data-k="dice" data-box>
                <DiceCard line={it.line} sp={it.sp} />
              </div>
            );
          case "stat": {
            const st = it.line.stat!;
            const d = st.to - st.from;
            return (
              <div key={it.id} id={it.id} className={s.stat} data-k="stat" data-box>
                <span>
                  <b>{it.line.who}</b>
                  {st.name} {st.from} → {st.to} <em data-up={d > 0 || undefined}>{(d > 0 ? "+" : "") + d}</em>
                </span>
              </div>
            );
          }
          case "sep":
            return it.text ? (
              <div key={it.id} id={it.id} className={s.cue} data-k="sep" data-box>
                <span>✷ {it.text} ✷</span>
              </div>
            ) : (
              <div key={it.id} id={it.id} className={s.div} data-k="sep" data-box aria-hidden>
                ✷
              </div>
            );
          case "end":
            return (
              <p key={it.id} id={it.id} className={s.emote} data-k="end" data-last={it.last || undefined}>
                {it.text}
              </p>
            );
          case "doc":
            return (
              <div key={it.id} id={it.id} data-k="doc" data-box>
                <div className={s.doc} data-hit={it.hit || undefined}>
                  <small>
                    {it.who ? `${it.who} · ` : ""}
                    {VIEW.doc}
                  </small>
                  {it.text}
                </div>
              </div>
            );
          case "chat":
            return <Chat key={it.id} id={it.id} who={it.who} text={it.text} hit={it.hit} k />;
          case "fold": {
            const isOpen = !!open[it.id];
            return (
              <div key={it.id} id={it.id} className={s.fold} data-k="chat">
                <button type="button" aria-expanded={isOpen} onClick={() => onFold(it.id)}>
                  {(isOpen ? VIEW.foldClose : VIEW.foldOpen(it.sub.length)) + (it.hits ? VIEW.foldHits(it.hits) : "")}
                </button>
                {isOpen && it.sub.map((c) => <Chat key={c.id} who={c.who} text={c.text} hit={c.hit} />)}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
