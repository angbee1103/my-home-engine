"use client";
/** 세계 설정 › 디자인(11-1) — 테마 모양 넷 · 색 샘플 일곱 · 직접 고른 색 넷(라이트 + 다크 — W9-①) · 글꼴 넷 · 브금(W4-②). 배경 · 효과는 SkinSec.tsx. 정해진 값과 #색 넷 · 유튜브 번호만 받아요(CSS는 안 받음) */
import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Toggle } from "@/features/admin/home/parts";
import { bgmSource } from "@/lib/media/youtube";
import { HAPPEN } from "@/lib/world/limits";
import { HT } from "@/lib/world/textHappen";
import { CountField } from "../Field";
import { FONT_STACK, PALETTE_COLORS, type WorldTone } from "@/lib/world/design";
import { ST } from "@/lib/world/textSet";
import { hardToRead } from "@/lib/world/input";
import { WORLD_FONTS, WORLD_PALETTES, WORLD_STYLES } from "@/lib/world/keys";
import { FONT_NAME, PALETTE_NAME, STYLE_NAME, WT } from "@/lib/world/text";
import styles from "../world.module.css";
import { Segs, Step } from "./parts";
import set from "./set.module.css";
import css from "./skin.module.css";
import type { WorldDraft } from "./useWorldDraft";

const S = WT.set;
const PARTS = ["bg", "sf", "tx", "ac"] as const;

export function ThemeSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put } = dr;
  // 다크를 끄고 다시 켜면 방금 고르던 것으로(저장하기 전까지)
  const kept = useRef<WorldTone | null>(f.dark);
  const setDark = (dark: WorldTone | null) => {
    if (dark) kept.current = dark;
    put({ dark });
  };
  return (
    <>
      <h3>{S.styleLab}</h3>
      <Segs
        label={S.field.style}
        items={WORLD_STYLES.map((x) => [x, STYLE_NAME[x]] as const)}
        value={f.style}
        onPick={(style) => put({ style })}
        testId="set-style"
      />
      <p className={styles.small}>{S.styleHint}</p>
      <Tone tone={{ pal: f.pal, cust: f.cust }} onTone={put} name={f.dark ? ST.tone.light : ""} id="" />
      {f.dark ? <p className={styles.small}>{ST.tone.lightHint}</p> : null}
      <div className={css.dark}>
        <Toggle
          on={!!f.dark}
          onChange={(on) => setDark(on ? (kept.current ?? { pal: f.pal === DARK_0 ? "violet" : DARK_0, cust: null }) : null)}
          label={ST.tone.on}
          sub={ST.tone.onSub}
          testId="set-dark"
        />
        {f.dark ? <Tone tone={f.dark} onTone={(t) => setDark({ ...f.dark!, ...t })} name={ST.tone.dark} id="dark-" /> : null}
      </div>
    </>
  );
}

/** 다크를 처음 켤 때 골라져 있는 샘플(라이트가 이미 이것이면 다른 어두운 샘플) */
const DARK_0 = "teal" as const;

/** 색 한 벌 고르기 — 샘플 일곱 · 직접 고른 넷. 라이트와 다크가 같이 써요 */
function Tone({ tone, onTone, name, id }: { tone: WorldTone; onTone: (t: Partial<WorldTone>) => void; /** 라이트 / 다크(다크가 없으면 빈 글) */ name: string; id: "" | "dark-" }) {
  const base = PALETTE_COLORS[tone.pal];
  const c = tone.cust ?? { bg: base.bg, sf: base.sf, tx: base.tx, ac: base.ac };
  const hard = hardToRead(c);
  const lab = (t: string) => (name ? `${name} · ${t}` : t);
  return (
    <>
      <h3>{lab(S.palLab)}</h3>
      <div
        className={set.pals}
        role="group"
        aria-label={lab(S.field.pal)}
        data-testid={`set-${id}pal`}
      >
        {WORLD_PALETTES.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={!tone.cust && p === tone.pal}
            onClick={() => onTone({ pal: p, cust: null })}
          >
            <span className={styles.dots} aria-hidden="true">
              {PARTS.map((x) => (
                <i key={x} style={{ background: PALETTE_COLORS[p][x] }} />
              ))}
            </span>
            {PALETTE_NAME[p]}
          </button>
        ))}
      </div>
      <h3>{lab(S.custLab)}</h3>
      <div className={set.cust}>
        {PARTS.map((x) => (
          <label key={x}>
            <input
              type="color"
              value={c[x]}
              aria-label={lab(S.custNames[x])}
              onChange={(e) => onTone({ cust: { ...c, [x]: e.target.value } })}
              data-testid={`set-${id}cust-${x}`}
            />
            {S.custNames[x]}
          </label>
        ))}
      </div>
      <p className={hard ? styles.err : styles.small}>
        {hard ? S.custHard : S.custFine}
      </p>
      {tone.cust ? (
        <Button onClick={() => onTone({ cust: null })}>{S.custBack}</Button>
      ) : null}
    </>
  );
}

export function FontSub({ dr }: { dr: WorldDraft }) {
  const { font, tfont } = dr.now;
  const titles = [null, ...WORLD_FONTS] as const;
  return (
    <>
      <h3>{S.tfontLab}</h3>
      <div
        className={set.fonts}
        role="group"
        aria-label={S.field.tfont}
        data-testid="set-tfont"
      >
        {titles.map((x) => (
          <button
            key={x ?? "same"}
            type="button"
            aria-pressed={x === tfont}
            style={{ fontFamily: FONT_STACK[x ?? font] }}
            onClick={() => dr.set({ tfont: x })}
          >
            <b>{x ? FONT_NAME[x] : S.tfontSame}</b>
            <span className={set.big}>{S.titleSample}</span>
          </button>
        ))}
      </div>
      <h3>{S.fontLab}</h3>
      <div
        className={set.fonts}
        role="group"
        aria-label={S.field.font}
        data-testid="set-font"
      >
        {WORLD_FONTS.map((x) => (
          <button
            key={x}
            type="button"
            aria-pressed={x === font}
            style={{ fontFamily: FONT_STACK[x] }}
            onClick={() => dr.set({ font: x })}
          >
            <b>{FONT_NAME[x]}</b>
            <span>{S.fontSample}</span>
          </button>
        ))}
      </div>
      <p className={styles.small}>{S.fontHint}</p>
    </>
  );
}

/** 유튜브 번호 둘 → 주소(입력 칸에 다시 보여 줄 때) */
export const bgmUrl = (yt: string, list: string): string =>
  list
    ? `https://www.youtube.com/watch?${yt ? `v=${yt}&` : ""}list=${list}`
    : yt
      ? `https://www.youtube.com/watch?v=${yt}`
      : "";

/**
 * 세계 설정 › 디자인 › 브금(W4-② · 시안 11-1 브금 탭 · 21 문서 3장) — 세계 브금 깔기 · 유튜브 주소 · 보일 이름 · 소리 크기.
 * 주소는 저장하지 않고 영상 · 플리 번호만(D5 11장 11번). 유튜브가 아닌 주소 · 빈 주소에 "깔기"면 고칠 것(저장 막힘)
 */
export function BgmSub({ dr }: { dr: WorldDraft }) {
  const { now: f, set: put, errors } = dr;
  const saved = bgmUrl(f.bgmYt, f.bgmList);
  const [text, setText] = useState<{ of: string; v: string } | null>(null);
  const shown = text && text.of === saved ? text.v : saved;
  const bad =
    !!text && text.of === saved && text.v.trim() !== "" && !bgmSource(text.v);
  const src = bgmSource(saved);
  const H = HT.set;
  return (
    <>
      <h3>{S.subs.bgm}</h3>
      <Toggle
        on={f.bgmOn}
        onChange={(bgmOn) => put({ bgmOn })}
        label={H.on}
        sub={H.onHint}
        testId="set-bgm-on"
      />
      {/* 주소 · 이름 · 소리 크기는 켰을 때만(시안 World-Set 11-1) */}
      {f.bgmOn ? (
        <>
          <label className={set.lab} htmlFor="set-bgm-url">
            {H.url}
          </label>
          <input
            id="set-bgm-url"
            className={styles.input}
            value={shown}
            maxLength={HAPPEN.bgmUrl}
            placeholder={H.urlPh}
            inputMode="url"
            aria-invalid={bad || !!errors.bgmYt || undefined}
            onChange={(e) => {
              const v = e.target.value;
              const s = bgmSource(v);
              if (!v.trim()) {
                setText(null);
                put({ bgmYt: "", bgmList: "" });
              } else if (s) {
                setText(null);
                put(
                  s.kind === "playlist"
                    ? { bgmYt: s.first ?? "", bgmList: s.list }
                    : { bgmYt: s.id, bgmList: "" },
                );
              } else setText({ of: saved, v });
            }}
            data-testid="set-bgm-url"
          />
          {bad || errors.bgmYt ? (
            <p className={styles.err}>{H.urlErr}</p>
          ) : src ? (
            <p className={styles.small}>
              {H.urlNow(src.kind === "playlist" ? H.urlList : H.urlVideo)}
            </p>
          ) : null}
          <CountField
            label={H.title}
            value={f.bgmT}
            max={HAPPEN.bgmTitle}
            placeholder={H.titlePh}
            onChange={(bgmT) => put({ bgmT })}
            testId="set-bgm-title"
          />
          <Step
            label={H.vol}
            value={f.bgmVol}
            min={HAPPEN.vol.min}
            max={HAPPEN.vol.max}
            step={HAPPEN.vol.step}
            unit={H.volUnit}
            onChange={(bgmVol) => put({ bgmVol })}
            testId="set-bgm-vol"
          />
        </>
      ) : null}
      <p className={styles.small}>{H.blockHint}</p>
    </>
  );
}
