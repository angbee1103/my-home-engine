"use client";

/**
 * 프로필 탭(시안 6-3 · 6-4) — 이름 묶음(버전 이름 · 이름 · 소속 · 날짜 · 태그) → 두상 · 기본 정보 표 → 소개 블록(글 · 표 · 스탯창, 넣은 차례).
 * 편집 중(쓴 사람)에는 글 · 그림 · 스탯 막대 색 · 블록 순서(↑ ↓)를 그 자리에서 고쳐요(D4 4-5).
 * 블록을 더하고 빼기 · 표 줄 · 만점 · 탭 구성 · 공개 범위는 쓰기 화면에서예요.
 */

import { RichEditor } from "@/components/common/editor/RichEditor";
import { RichView } from "@/components/common/editor/RichView";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { Icon } from "@/components/icons/Icon";
import { CARD_LIMITS, DECO_RANGE, TITLE_MAX } from "@/lib/config/limits";
import { CARD_RATIO, type CardBlock, type CardData } from "@/lib/data/card";
import type { Reach } from "@/lib/data/types";
import { BLOCK_NAME, VIEW } from "@/lib/text/card";
import type { CardEditApi } from "./useCardEdit";
import styles from "./view.module.css";

type Props = { edit: CardEditApi; tags: string[]; reach: Reach; onPickHead: () => void };

export function CardHeader({ edit, tags }: { edit: CardEditApi; tags: string[] }) {
  const { title, card } = edit.value;
  const sub = [card.aff, card.date].filter(Boolean).join(" · ");
  return (
    <div className={styles.head} data-testid="card-head">
      {edit.on ? (
        <input
          className={styles.verInput}
          value={card.ver.name}
          maxLength={CARD_LIMITS.field}
          placeholder={VIEW.verUnnamed}
          aria-label={VIEW.verName}
          onChange={(e) => edit.local({ card: { ...card, ver: { ...card.ver, name: e.target.value } } })}
          onBlur={() => edit.commit({})}
        />
      ) : (
        card.ver.name && <div className={styles.verName}>{card.ver.name}</div>
      )}
      {edit.on ? (
        <input className={styles.nameInput} value={title} maxLength={TITLE_MAX} aria-label="캐릭터 이름" onChange={(e) => edit.local({ title: e.target.value })} onBlur={() => edit.commit({})} />
      ) : (
        <h1 className={styles.name}>{title}</h1>
      )}
      {sub && <p className={styles.sub}>{sub}</p>}
      {tags.length > 0 && (
        <div className={styles.tags}>
          {tags.map((t) => (
            <span key={t} className={styles.tag}>
              #{t}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function CardProfile({ edit, tags, reach, onPickHead }: Props) {
  const c = edit.value.card;
  const put = (card: CardData) => edit.local({ card });
  const rows = [...(c.line ? [{ k: VIEW.line, v: c.line, line: true }] : []), ...c.basics.map((r) => ({ ...r, line: false }))];
  const moveBlock = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= c.intro.length) return;
    const a = [...c.intro];
    [a[i], a[j]] = [a[j]!, a[i]!];
    edit.commit({ card: { ...c, intro: a } });
    edit.remount(); // 글 편집기는 처음 값만 받아서 — 바뀐 차례대로 새로 그려요
  };
  const setBlock = (i: number, b: CardBlock) => put({ ...c, intro: c.intro.map((x, k) => (k === i ? b : x)) });

  return (
    <div data-testid="card-profile">
      <CardHeader edit={edit} tags={tags} />
      <div className={styles.pf}>
        <div className={styles.headPic}>
          <CroppedImage img={c.head?.img ?? null} ratio={CARD_RATIO.head} crop={c.head?.crop} alt="" />
          {edit.on && (
            <button type="button" className={styles.editPic} onClick={onPickHead} aria-label={VIEW.headPick} title={VIEW.headPick}>
              <Icon name="image" size={18} />
            </button>
          )}
        </div>
        <table className={styles.tb}>
          <tbody>
            {rows.map((r, i) =>
              edit.on && !r.line ? (
                <tr key={`b-${i}`}>
                  <th>
                    <input
                      className={styles.cellInput}
                      value={r.k}
                      maxLength={CARD_LIMITS.field}
                      aria-label="칸 이름"
                      onChange={(e) => put({ ...c, basics: c.basics.map((x, k) => (k === i - (c.line ? 1 : 0) ? { ...x, k: e.target.value } : x)) })}
                      onBlur={() => edit.commit({})}
                    />
                  </th>
                  <td>
                    <input
                      className={styles.cellInput}
                      value={r.v}
                      maxLength={CARD_LIMITS.field}
                      aria-label={`${r.k || "칸"} 내용`}
                      onChange={(e) => put({ ...c, basics: c.basics.map((x, k) => (k === i - (c.line ? 1 : 0) ? { ...x, v: e.target.value } : x)) })}
                      onBlur={() => edit.commit({})}
                    />
                  </td>
                </tr>
              ) : (
                <tr key={`b-${i}`}>
                  <th>{r.k}</th>
                  <td>{r.v}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>

      <div className={styles.blocks}>
        {c.intro.map((b, i) => (
          <div key={i} className={styles.block} data-kind={b.t} data-testid="card-block">
            {edit.on && c.intro.length > 1 && (
              <div className={styles.blockOps} role="group" aria-label={VIEW.blockMove(BLOCK_NAME[b.t])}>
                <span className={styles.blockName}>{BLOCK_NAME[b.t]}</span>
                <button type="button" className={styles.iconBtn} aria-label={`${BLOCK_NAME[b.t]} ${VIEW.up}`} disabled={i === 0} onClick={() => moveBlock(i, -1)}>
                  <Icon name="arrowUp" size={16} />
                </button>
                <button type="button" className={styles.iconBtn} aria-label={`${BLOCK_NAME[b.t]} ${VIEW.down}`} disabled={i === c.intro.length - 1} onClick={() => moveBlock(i, 1)}>
                  <Icon name="arrowDown" size={16} />
                </button>
              </div>
            )}
            <Block block={b} edit={edit} reach={reach} onChange={(nb) => setBlock(i, nb)} index={i} />
          </div>
        ))}
      </div>
    </div>
  );
}

function Block({ block: b, edit, reach, onChange, index }: { block: CardBlock; edit: CardEditApi; reach: Reach; onChange: (b: CardBlock) => void; index: number }) {
  const color = edit.value.card.color;
  if (b.t === "text") {
    if (!edit.on) return <RichView value={b.body} font={edit.value.card.font.body} baseLineHeight={1.85} className={styles.intro} />;
    return (
      <div
        className={styles.introEdit}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) edit.commit({});
        }}
      >
        <RichEditor
          key={`intro-${edit.rev}-${index}`}
          value={b.body}
          onChange={(body) => onChange({ t: "text", body })}
          letterSpacing
          lineHeights={DECO_RANGE.card.lineHeights}
          baseLineHeight={1.85}
          reach={reach}
          label="소개 글"
        />
      </div>
    );
  }
  if (b.t === "table") {
    return (
      <table className={styles.tb}>
        <tbody>
          {b.rows.map((r, i) => (
            <tr key={i}>
              <th>{r.k}</th>
              <td>
                {edit.on ? (
                  <input
                    className={styles.cellInput}
                    value={r.v}
                    maxLength={CARD_LIMITS.field}
                    aria-label={`${r.k || "칸"} 내용`}
                    onChange={(e) => onChange({ ...b, rows: b.rows.map((x, k) => (k === i ? { ...x, v: e.target.value } : x)) })}
                    onBlur={() => edit.commit({})}
                  />
                ) : (
                  r.v
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  return (
    <div className={styles.stats}>
      <div className={styles.statsHead}>
        <strong>{VIEW.stats}</strong>
        <span>{VIEW.statMax(b.max)}</span>
      </div>
      {b.rows.map((r, i) => (
        <div key={i} className={styles.statRow} style={{ ["--bar" as string]: r.c || color }}>
          <span className={styles.statKey}>{r.k}</span>
          <span className={styles.bar} role="img" aria-label={`${r.k} ${r.n} / ${b.max}`}>
            <i style={{ width: `${Math.max(0, Math.min(100, (r.n / b.max) * 100))}%` }} />
          </span>
          <span className={styles.statNum}>{r.n}</span>
          {edit.on && (
            <label className={styles.colorPick} title={VIEW.barColor(r.k)}>
              <span className="sr-only">{VIEW.barColor(r.k)}</span>
              <input type="color" value={r.c || color} onChange={(e) => onChange({ ...b, rows: b.rows.map((x, k) => (k === i ? { ...x, c: e.target.value } : x)) })} onBlur={() => edit.commit({})} />
            </label>
          )}
        </div>
      ))}
    </div>
  );
}
