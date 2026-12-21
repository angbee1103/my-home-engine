"use client";

/**
 * 쓰기 화면의 "소개 쓰기"(시안 6-5 · 6-6) — 글 · 표 · 스탯창을 꺼내 넣고, 넣은 뒤에 순서를 바꿔요(↑ ↓) · 빼요(×).
 * - 글 = 서식 글(F4 RichEditor — 글자 사이 · 줄 간격은 프로필 값 · 글 전체 글꼴은 이 카드의 본문 글꼴).
 * - 표 = 칸 이름과 내용 여러 줄.
 * - 스탯창 = 만점(STAT_MAX — 낮추면 넘는 값은 만점으로) · 능력치 줄(이름 · 수치 · 막대 색) · [캐릭터 색으로 맞추기].
 */

import { useState } from "react";
import { RichEditor } from "@/components/common/editor/RichEditor";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { CARD_LIMITS, DECO_RANGE, STAT_MAX } from "@/lib/config/limits";
import type { CardBlock, CardData, StatMax } from "@/lib/data/card";
import type { Reach } from "@/lib/data/types";
import { EMPTY_BLOCKS } from "@/lib/richtext/blocks";
import { BLOCK_NAME, WRITE } from "@/lib/text/card";
import { RowList } from "./InfoSections";
import styles from "./write.module.css";

type Props = { card: CardData; onCard: (c: CardData) => void; reach: Reach };

export function IntroSection({ card, onCard, reach }: Props) {
  const toast = useToast();
  // 글 칸의 편집기는 처음 값만 받아요 — 칸마다 번호를 붙여 옮겨도 같은 편집기가 따라가게
  const [keys, setKeys] = useState<number[]>(() => card.intro.map((_, i) => i));
  const [next, setNext] = useState(card.intro.length);
  const blocks = card.intro;
  const put = (intro: CardBlock[], k: number[] = keys) => {
    setKeys(k);
    onCard({ ...card, intro });
  };
  const add = (b: CardBlock) => {
    if (blocks.length >= CARD_LIMITS.blocks) {
      toast.show(WRITE.blocksFull);
      return;
    }
    put([...blocks, b], [...keys, next]);
    setNext((n) => n + 1);
    toast.show(WRITE.blockAdded(BLOCK_NAME[b.t]));
  };
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= blocks.length) return;
    const a = [...blocks];
    const k = [...keys];
    [a[i], a[j]] = [a[j]!, a[i]!];
    [k[i], k[j]] = [k[j]!, k[i]!];
    put(a, k);
  };
  const set = (i: number, b: CardBlock) => put(blocks.map((x, k) => (k === i ? b : x)));

  return (
    <section className={styles.card} aria-labelledby="card-intro-h">
      <h2 id="card-intro-h">{WRITE.intro}</h2>
      <p className={styles.sub}>{WRITE.introSub}</p>
      <div className={styles.blockTools} role="group" aria-label={WRITE.intro}>
        <button type="button" aria-label={WRITE.addTextAria} onClick={() => add({ t: "text", body: EMPTY_BLOCKS })}>
          <Icon name="pencil" size={16} />
          {WRITE.addText}
        </button>
        <button type="button" aria-label={WRITE.addTableAria} onClick={() => add({ t: "table", rows: [{ k: "", v: "" }] })}>
          <Icon name="menu" size={16} />
          {WRITE.addTable}
        </button>
        <button type="button" aria-label={WRITE.addStatAria} onClick={() => add({ t: "stat", max: 100, rows: [{ k: "", n: 50, c: card.color }] })}>
          <Icon name="widgets" size={16} />
          {WRITE.addStat}
        </button>
      </div>
      {blocks.length === 0 && <p className={styles.sub}>{WRITE.noBlocks}</p>}
      {blocks.map((b, i) => (
        <div key={keys[i] ?? i} className={styles.blk} data-testid="write-block" data-kind={b.t}>
          <div className={styles.blkHead}>
            <strong>{BLOCK_NAME[b.t]}</strong>
            <span className={styles.ops}>
              <button type="button" className={styles.ic} aria-label={`${BLOCK_NAME[b.t]} ${WRITE.up}`} disabled={i === 0} onClick={() => move(i, -1)}>
                <Icon name="arrowUp" size={16} />
              </button>
              <button type="button" className={styles.ic} aria-label={`${BLOCK_NAME[b.t]} ${WRITE.down}`} disabled={i === blocks.length - 1} onClick={() => move(i, 1)}>
                <Icon name="arrowDown" size={16} />
              </button>
              <button
                type="button"
                className={styles.ic}
                aria-label={`${BLOCK_NAME[b.t]} · ${WRITE.removeBlock}`}
                onClick={() =>
                  put(
                    blocks.filter((_, k) => k !== i),
                    keys.filter((_, k) => k !== i),
                  )
                }
              >
                <Icon name="close" size={16} />
              </button>
            </span>
          </div>
          {b.t === "text" && (
            <RichEditor
              value={b.body}
              onChange={(body) => set(i, { t: "text", body })}
              font={card.font.body}
              onFont={(f) => onCard({ ...card, font: { ...card.font, body: f } })}
              letterSpacing
              lineHeights={DECO_RANGE.card.lineHeights}
              baseLineHeight={1.85}
              reach={reach}
              label="소개 글"
              placeholder={WRITE.introPlaceholder}
            />
          )}
          {b.t === "table" && <RowList rows={b.rows} onChange={(rows) => set(i, { t: "table", rows })} />}
          {b.t === "stat" && <StatEditor block={b} color={card.color} onChange={(nb) => set(i, nb)} />}
        </div>
      ))}
    </section>
  );
}

function StatEditor({ block: b, color, onChange }: { block: Extract<CardBlock, { t: "stat" }>; color: string; onChange: (b: CardBlock) => void }) {
  const rows = b.rows;
  const setRows = (r: typeof rows) => onChange({ ...b, rows: r });
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= rows.length) return;
    const a = [...rows];
    [a[i], a[j]] = [a[j]!, a[i]!];
    setRows(a);
  };
  return (
    <div>
      <div className={styles.statTools}>
        <label>
          {WRITE.statMax}{" "}
          <select
            className={styles.sel}
            aria-label={WRITE.statMaxAria}
            value={b.max}
            onChange={(e) => {
              const max = Number(e.target.value) as StatMax;
              onChange({ ...b, max, rows: rows.map((r) => ({ ...r, n: Math.min(r.n, max) })) });
            }}
          >
            {STAT_MAX.map((m) => (
              <option key={m} value={m}>
                {m}점
              </option>
            ))}
          </select>
        </label>
        <button type="button" className={styles.add} onClick={() => setRows(rows.map((r) => ({ ...r, c: color })))}>
          {WRITE.statChar}
        </button>
      </div>
      <div className={styles.rows}>
        {rows.map((r, i) => (
          <div key={i} className={styles.statLine}>
            <input className={styles.kin} value={r.k} maxLength={CARD_LIMITS.field} aria-label={WRITE.statKey} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, k: e.target.value } : x)))} />
            <input
              className={styles.num}
              type="number"
              min={0}
              max={b.max}
              value={r.n}
              aria-label={WRITE.statNum(r.k, b.max)}
              onChange={(e) => {
                const n = Math.max(0, Math.min(b.max, Math.round(Number(e.target.value) || 0)));
                setRows(rows.map((x, k) => (k === i ? { ...x, n } : x)));
              }}
            />
            <label className={styles.cpk}>
              <span className="sr-only">{WRITE.statColor(r.k)}</span>
              <input type="color" value={r.c} onChange={(e) => setRows(rows.map((x, k) => (k === i ? { ...x, c: e.target.value } : x)))} />
            </label>
            <span className={styles.bar} aria-hidden="true">
              <i style={{ width: `${(r.n / b.max) * 100}%`, background: r.c }} />
            </span>
            <span className={styles.ops}>
              <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.statKey} ${WRITE.up}`} disabled={i === 0} onClick={() => move(i, -1)}>
                <Icon name="arrowUp" size={16} />
              </button>
              <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.statKey} ${WRITE.down}`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                <Icon name="arrowDown" size={16} />
              </button>
              <button type="button" className={styles.ic} aria-label={`${r.k || WRITE.statKey} · ${WRITE.removeRow}`} onClick={() => setRows(rows.filter((_, k) => k !== i))}>
                <Icon name="close" size={16} />
              </button>
            </span>
          </div>
        ))}
        {rows.length < CARD_LIMITS.rows && (
          <button type="button" className={styles.add} onClick={() => setRows([...rows, { k: "", n: Math.round(b.max / 2), c: color }])}>
            {WRITE.addStatRow}
          </button>
        )}
      </div>
    </div>
  );
}
