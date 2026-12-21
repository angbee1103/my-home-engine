"use client";

/**
 * 쓰기 화면의 "이름과 태그" · "탭 구성" · "얼굴과 기본 정보" 칸(시안 6-5 · 6-6).
 * 칸 이름도 직접 고치고, 줄은 마음대로 더하고 빼고 위아래로 옮겨요(↑ ↓ — 끌기 대신 버튼 · 00 문서 규칙 18).
 */

import { useState } from "react";
import { VisibilityField } from "@/components/common/VisibilityField";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { ImagePicker } from "@/components/common/media/ImagePicker";
import { Icon } from "@/components/icons/Icon";
import type { Visibility } from "@/lib/config/keys";
import { CARD_LIMITS, TAG_MAX, TITLE_MAX } from "@/lib/config/limits";
import { CARD_RATIO, type CardData, type CardRow } from "@/lib/data/card";
import type { BoardItem, Reach } from "@/lib/data/types";
import { boardTargetOf } from "@/lib/data/targets";
import { isHex } from "@/lib/richtext/blocks";
import { VIEW, WRITE } from "@/lib/text/card";
import styles from "./write.module.css";

export type Basics = { title: string; tags: string[]; vis: Visibility; pw: string };

type NamesProps = {
  board: BoardItem;
  value: Basics;
  onValue: (p: Partial<Basics>) => void;
  card: CardData;
  onCard: (c: CardData) => void;
  mode: "new" | "edit";
  savedVis?: Visibility;
  nameError: boolean;
  pwError?: string;
};

export function NamesSection({ board, value, onValue, card, onCard, mode, savedVis, nameError, pwError }: NamesProps) {
  const [tag, setTag] = useState("");
  const [hex, setHex] = useState(card.color);
  const addTag = () => {
    const t = tag.trim().replace(/^#+/, "").trim().slice(0, TAG_MAX.length);
    if (t && !value.tags.includes(t) && value.tags.length < TAG_MAX.perPost) onValue({ tags: [...value.tags, t] });
    setTag("");
  };
  return (
    <section className={styles.card} aria-labelledby="card-names-h">
      <h2 id="card-names-h">{WRITE.names}</h2>
      <div className={styles.grid3}>
        <label>
          <span className={styles.lab}>{WRITE.name}</span>
          <input
            className={styles.inp}
            value={value.title}
            maxLength={TITLE_MAX}
            aria-invalid={nameError}
            aria-describedby={nameError ? "card-name-err" : undefined}
            onChange={(e) => onValue({ title: e.target.value })}
            data-testid="card-name"
          />
        </label>
        <label>
          <span className={styles.lab}>{WRITE.aff}</span>
          <input className={styles.inp} value={card.aff} maxLength={CARD_LIMITS.field} onChange={(e) => onCard({ ...card, aff: e.target.value })} />
        </label>
        <label>
          <span className={styles.lab}>{WRITE.date}</span>
          <input className={styles.inp} value={card.date} maxLength={CARD_LIMITS.field} placeholder="2025.03.14" onChange={(e) => onCard({ ...card, date: e.target.value })} />
        </label>
      </div>
      {nameError && (
        <p id="card-name-err" className={styles.warn} role="alert">
          {WRITE.nameEmpty}
        </p>
      )}
      <label>
        <span className={styles.lab}>{WRITE.line}</span>
        <input className={styles.inp} value={card.line} maxLength={CARD_LIMITS.field} onChange={(e) => onCard({ ...card, line: e.target.value })} />
      </label>

      <span className={styles.lab}>{WRITE.tags}</span>
      <div className={styles.chips}>
        {value.tags.map((t) => (
          <span key={t} className={styles.chip}>
            #{t}
            <button type="button" aria-label={WRITE.tagRemove(t)} onClick={() => onValue({ tags: value.tags.filter((x) => x !== t) })}>
              ×
            </button>
          </span>
        ))}
        <input
          className={styles.inp}
          value={tag}
          placeholder={WRITE.tagPlaceholder}
          aria-label={WRITE.tagPlaceholder}
          onChange={(e) => setTag(e.target.value)}
          onBlur={addTag}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              addTag();
            }
          }}
        />
      </div>

      <span className={styles.lab}>{WRITE.charColor}</span>
      <div className={styles.colorRow}>
        <label className={styles.cpk}>
          <span className="sr-only">{WRITE.charColorPick}</span>
          <input
            type="color"
            value={card.color}
            onChange={(e) => {
              setHex(e.target.value);
              onCard({ ...card, color: e.target.value });
            }}
          />
        </label>
        <input
          className={[styles.inp, styles.hex].join(" ")}
          value={hex}
          maxLength={7}
          aria-label={WRITE.charColorCode}
          onChange={(e) => {
            setHex(e.target.value);
            const v = e.target.value.trim();
            const h = v.startsWith("#") ? v : `#${v}`;
            if (isHex(h)) onCard({ ...card, color: h.toLowerCase() });
          }}
        />
      </div>

      <span className={styles.lab}>{WRITE.vis}</span>
      <VisibilityField
        kind="card"
        board={boardTargetOf(board)}
        value={value.vis}
        onChange={(vis) => onValue({ vis })}
        password={value.pw}
        onPassword={(pw) => onValue({ pw })}
        mode={mode}
        savedVis={savedVis}
        look="seg"
        pwError={pwError}
      />
    </section>
  );
}

export function TabsSection({ card, onCard }: { card: CardData; onCard: (c: CardData) => void }) {
  const none = !card.tabs.profile && !card.tabs.log && !card.tabs.rel;
  return (
    <section className={styles.card} aria-labelledby="card-tabs-h">
      <h2 id="card-tabs-h">{WRITE.tabs}</h2>
      <p className={styles.sub}>{WRITE.tabsSub}</p>
      <div className={styles.checks}>
        {(["profile", "log", "rel"] as const).map((t) => (
          <label key={t} className={styles.check}>
            <input type="checkbox" checked={card.tabs[t]} onChange={() => onCard({ ...card, tabs: { ...card.tabs, [t]: !card.tabs[t] } })} />
            {VIEW.tabs[t]}
          </label>
        ))}
      </div>
      {none && <p className={styles.sub}>{WRITE.noTab}</p>}
    </section>
  );
}

/** 칸 이름 · 내용 줄 목록(기본 정보 · 표가 같이 씀) */
export function RowList({ rows, onChange, max = CARD_LIMITS.rows }: { rows: CardRow[]; onChange: (r: CardRow[]) => void; max?: number }) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const a = [...rows];
    [a[i], a[j]] = [a[j]!, a[i]!];
    onChange(a);
  };
  return (
    <div className={styles.rows}>
      {rows.map((r, i) => (
        <div key={i} className={styles.rowLine}>
          <input className={styles.kin} value={r.k} maxLength={CARD_LIMITS.field} aria-label={WRITE.rowKey} onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, k: e.target.value } : x)))} />
          <input className={styles.vin} value={r.v} maxLength={CARD_LIMITS.field} aria-label={WRITE.rowVal(r.k)} onChange={(e) => onChange(rows.map((x, k) => (k === i ? { ...x, v: e.target.value } : x)))} />
          <span className={styles.ops}>
            <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.rowKey} ${WRITE.up}`} disabled={i === 0} onClick={() => move(i, -1)}>
              <Icon name="arrowUp" size={16} />
            </button>
            <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.rowKey} ${WRITE.down}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
              <Icon name="arrowDown" size={16} />
            </button>
            <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.rowKey} · ${WRITE.removeRow}`} onClick={() => onChange(rows.filter((_, k) => k !== i))}>
              <Icon name="close" size={16} />
            </button>
          </span>
        </div>
      ))}
      {rows.length < max && (
        <button type="button" className={styles.add} onClick={() => onChange([...rows, { k: "", v: "" }])}>
          {WRITE.addRow}
        </button>
      )}
    </div>
  );
}

export function BasicsSection({ card, onCard, reach }: { card: CardData; onCard: (c: CardData) => void; reach: Reach }) {
  const [pick, setPick] = useState(false);
  return (
    <section className={styles.card} aria-labelledby="card-basics-h">
      <h2 id="card-basics-h">{WRITE.basics}</h2>
      <p className={styles.sub}>{WRITE.basicsSub}</p>
      <div className={styles.basicsRow}>
        <button type="button" className={styles.head} aria-label={VIEW.headPick} onClick={() => setPick(true)}>
          {card.head ? <CroppedImage img={card.head.img} ratio={CARD_RATIO.head} crop={card.head.crop} /> : WRITE.headPick}
        </button>
        <RowList rows={card.basics} onChange={(basics) => onCard({ ...card, basics })} />
      </div>
      <ImagePicker
        open={pick}
        onClose={() => setPick(false)}
        title={VIEW.headPick}
        slots={[{ key: "head", label: VIEW.headPick, ratio: CARD_RATIO.head }]}
        value={card.head ? { img: card.head.img, crops: { head: card.head.crop } } : null}
        reach={reach}
        onPick={(v) => {
          onCard({ ...card, head: { img: v.img, crop: v.crops.head! } });
          setPick(false);
        }}
      />
    </section>
  );
}
