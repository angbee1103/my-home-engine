"use client";

/**
 * 게임 스토어풍의 아래 칸(시안 5-9 · 5-10): 권장 사양(캐릭터마다) · 사용자 평가 · 옆 칸(출연 · 추가 콘텐츠).
 * 폰: 권장 사양은 캐릭터 단추로 하나씩 · 출연 칸은 없음 · 추가 콘텐츠는 맨 아래(시안 5-10).
 */

import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { charName, PAIR_RATIO, type CharKey, type PairChar } from "@/lib/data/pair";
import type { StoreFrame, StoreReview } from "@/lib/data/pairFrames2";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FULL, STORE } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import { FeatRows, RemoveChar } from "../shared";
import type { FrameCtx } from "../types";
import type { FrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./store.module.css";

const shown = (c: PairChar) => c.name.trim() || `[캐릭터 ${c.key}]`;

/** 캐릭터 한 명의 사양 표(키 · 성별 · 특징 · 색 · 참고) */
function SpecTable({ c, ctx, fx }: { c: PairChar; ctx: FrameCtx; fx: FrameEdit }) {
  const { editing, narrow } = ctx;
  return (
    <table className={styles.spec}>
      <tbody>
        <tr>
          <th>{STORE.height}</th>
          <td>
            <Field value={c.h} onCommit={(v) => fx.setChar(c.key, { h: v.trim() })} label={FULL.heightAria} editing={editing} size={3} maxLength={PAIR_LIMITS.short} />
            cm
          </td>
        </tr>
        {(editing || c.sex.trim()) && (
          <tr>
            <th>{STORE.sex}</th>
            <td>
              <Field value={c.sex} onCommit={(v) => fx.setChar(c.key, { sex: v })} label={FULL.sex} placeholder={PAIRTAB.sex} editing={editing} size={6} maxLength={PAIR_LIMITS.field} />
            </td>
          </tr>
        )}
        {(editing || c.feats.some((f) => f.trim())) && (
          <tr>
            <th>{STORE.feats}</th>
            <td style={{ lineHeight: 1.7 }}>
              <FeatRows c={c} editing={editing} fx={fx} />
            </td>
          </tr>
        )}
        {!narrow && (
          <tr>
            <th>{STORE.color}</th>
            <td>
              <span className={styles.chip}>
                <i style={{ background: c.hair }} />
                {FULL.hair}
              </span>
              <span className={styles.chip}>
                <i style={{ background: c.eye }} />
                {FULL.eye}
              </span>
            </td>
          </tr>
        )}
        {(editing || c.note.trim()) && (
          <tr>
            <th>{STORE.note}</th>
            <td>
              <Field value={c.note} onCommit={(v) => fx.setChar(c.key, { note: v })} label={FULL.note} placeholder={narrow ? STORE.notePhM : STORE.notePh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
            </td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

/** 전신 3:5 — 보기에서 누르면 원본(미디어 칸과 잇지 않아요 — 고침 2026-12-03) · 편집 중엔 그림 넣기 */
function FullPic({ c, ctx, fx, onFull, className }: { c: PairChar; ctx: FrameCtx; fx: FrameEdit; onFull: (k: CharKey) => void; className: string }) {
  const label = FRAME_PIC.full(charName(c));
  if (ctx.editing)
    return <FramePic img={c.full?.img} ratio={PAIR_RATIO.full} crop={c.full?.crop} label={label} editing onEdit={() => fx.pickChar(c.key, "full")} emptyText={PAIRTAB.fullEmpty(c.key)} className={className} style={{ borderTopColor: c.point }} />;
  if (!c.full) return null;
  return (
    <button type="button" className={[styles.fullBtn, className].join(" ")} style={{ borderTopColor: c.point }} aria-label={STORE.mediaPick(label)} onClick={() => onFull(c.key)}>
      <FramePic img={c.full.img} ratio={PAIR_RATIO.full} crop={c.full.crop} label={label} editing={false} className={styles.fullPic} />
    </button>
  );
}

export function StoreSpec({ ctx, fx, onFull }: { ctx: FrameCtx; fx: FrameEdit; onFull: (k: CharKey) => void }) {
  const { pair: p, editing, narrow } = ctx;
  const [pick, setPick] = useState<CharKey>(p.chars[0]!.key);
  const cur = p.chars.find((c) => c.key === pick) ?? p.chars[0]!;

  if (narrow) {
    return (
      <section>
        <h2 className={styles.h2}>{STORE.spec}</h2>
        <div className={styles.segs}>
          {p.chars.map((c) => (
            <button key={c.key} type="button" className={styles.seg} aria-pressed={c.key === cur.key} onClick={() => setPick(c.key)}>
              {c.key} · {shown(c)}
            </button>
          ))}
        </div>
        {editing && (
          <div className={styles.segEdit}>
            {fx.canAdd && (
              <button type="button" className={fs.eadd} onClick={fx.addChar}>
                {FULL.addChar}
              </button>
            )}
            {fx.canRemove && (
              <button type="button" className={fs.eadd} onClick={() => fx.removeChar(cur.key)}>
                {STORE.rmCur}
              </button>
            )}
          </div>
        )}
        <div className={styles.specM} data-testid="frame-store-spec">
          <FullPic c={cur} ctx={ctx} fx={fx} onFull={onFull} className={styles.specFullM ?? ""} />
          <div>
            <SpecTable c={cur} ctx={ctx} fx={fx} />
          </div>
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2 className={styles.h2}>{STORE.spec}</h2>
      <div className={styles.specGrid} style={{ gridTemplateColumns: `repeat(${p.chars.length <= 2 ? 2 : 3}, minmax(0, 1fr))` }}>
        {p.chars.map((c) => (
          <div key={c.key} className={styles.specChar} data-testid="frame-store-spec">
            <RemoveChar c={c} fx={fx} editing={editing} className={styles.specRm} />
            <div className={styles.specHead}>
              <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={editing} onEdit={() => fx.pickChar(c.key, "bust")} className={styles.specBust} style={{ borderLeftColor: c.point }} />
              <strong>
                {c.key} ·{" "}
                {editing ? <Field value={c.name} onCommit={(v) => fx.setChar(c.key, { name: v })} label={`${PAIRTAB.charPh(c.key)} 이름`} placeholder={PAIRTAB.charPh(c.key)} editing size={7} maxLength={PAIR_LIMITS.field} /> : shown(c)}
              </strong>
            </div>
            <SpecTable c={c} ctx={ctx} fx={fx} />
            <FullPic c={c} ctx={ctx} fx={fx} onFull={onFull} className={styles.specFull ?? ""} />
          </div>
        ))}
        {editing && fx.canAdd && (
          <button type="button" className={[fs.eadd, styles.specAdd].join(" ")} onClick={fx.addChar}>
            {FULL.addChar}
          </button>
        )}
      </div>
    </section>
  );
}

export function StoreReviews({
  ctx,
  fx,
  reviews,
  all,
  days,
  set,
}: {
  ctx: FrameCtx;
  fx: FrameEdit;
  reviews: StoreReview[];
  all: StoreReview[];
  days: number;
  set: (fn: (s: StoreFrame) => StoreFrame) => void;
}) {
  const { editing, pair: p } = ctx;
  if (!editing && reviews.length === 0) return null;
  const at = (r: StoreReview) => all.indexOf(r);
  const put = (i: number, patch: Partial<StoreReview>) => set((s) => ({ ...s, reviews: s.reviews.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
  return (
    <section>
      <h2 className={styles.h2}>{STORE.reviews}</h2>
      <div className={styles.reviews}>
        {reviews.map((r) => {
          const i = at(r);
          const who = fx.byKey(r.who);
          return (
            <article key={i} className={styles.review} data-testid="frame-store-review">
              <div className={styles.rvWho}>
                <FramePic img={who.bust?.img} ratio={1} crop={who.bust?.crop} label={FRAME_PIC.bust(charName(who))} editing={editing} onEdit={() => fx.pickChar(who.key, "bust")} className={styles.rvBust} />
                <div className={styles.rvName}>
                  <strong>{shown(who)}</strong>
                  <span>{STORE.days(days)}</span>
                </div>
                <span className={styles.rvRecM}>
                  <Icon name="thumbUp" size={16} />
                  {STORE.recommend}
                </span>
              </div>
              <div className={styles.rvBody}>
                <div className={styles.rvRec}>
                  <Icon name="thumbUp" size={22} />
                  <strong>{STORE.recommend}</strong>
                </div>
                <p className={styles.rvText}>
                  {editing ? <Field value={r.t} onCommit={(v) => put(i, { t: v })} label={STORE.reviewAria} placeholder={STORE.reviewPh} editing multiline maxLength={PAIR_LIMITS.field} /> : `"${r.t}"`}
                </p>
              </div>
              {editing && (
                <span className={styles.rvOps}>
                  <button type="button" className={styles.swap} aria-label={STORE.swap} onClick={() => put(i, { who: fx.nextKey(r.who) })}>
                    {shown(who)} ⇄
                  </button>
                  <button type="button" className={fs.erm} aria-label={STORE.reviewRemove} onClick={() => set((s) => ({ ...s, reviews: s.reviews.filter((_, j) => j !== i) }))}>
                    <Icon name="minus" size={12} />
                  </button>
                </span>
              )}
            </article>
          );
        })}
        {editing && all.length < PAIR_FRAME_LIMITS.reviews && (
          <button type="button" className={fs.eadd} onClick={() => set((s) => ({ ...s, reviews: [...s.reviews, { who: p.chars[0]!.key, t: "" }] }))}>
            {STORE.addReview}
          </button>
        )}
      </div>
    </section>
  );
}

/** 옆 칸(PC: 출연 · 추가 콘텐츠 / 폰: 추가 콘텐츠만 — 맨 아래) */
export function StoreAside({ ctx, fx }: { ctx: FrameCtx; fx: FrameEdit }) {
  const { pair: p, editing, narrow } = ctx;
  const imgs = pairImages(p);
  const viewAt = (label: string) => ctx.view(imgs, Math.max(0, imgs.findIndex((x) => x.label === label)));
  const extras = (editing || p.extras.length > 0) && (
    <div className={narrow ? undefined : styles.pan} data-testid="frame-store-extras">
      {narrow ? <h2 className={styles.h2}>{STORE.extrasM}</h2> : <div className={styles.small}>{STORE.extras}</div>}
      <div className={styles.extras}>
        {p.extras.map((x, i) => (
          <span key={i} className={styles.extraWrap}>
            <FramePic img={x.img} ratio={1} crop={x.crops.sq} label={FRAME_PIC.extra(x.label, i)} editing={editing} onEdit={() => fx.pickExtra(i)} onView={() => viewAt(FRAME_PIC.extra(x.label, i))} className={styles.extra} />
            {editing && (
              <button type="button" className={[fs.erm, styles.extraRm].join(" ")} aria-label={FULL.extraRemove} onClick={() => fx.removeExtra(i)}>
                <Icon name="minus" size={12} />
              </button>
            )}
          </span>
        ))}
        {editing && p.extras.length < PAIR_LIMITS.extras && (
          <button type="button" className={[fs.eadd, styles.extraAdd].join(" ")} onClick={() => fx.pickExtra(null)}>
            {narrow ? STORE.addExtra : STORE.addMedia}
          </button>
        )}
      </div>
    </div>
  );
  if (narrow) return extras ? <section>{extras}</section> : null;
  return (
    <aside className={styles.aside}>
      <div className={styles.pan}>
        <div className={styles.small}>{STORE.cast}</div>
        {p.chars.map((c) => (
          <div key={c.key} className={styles.castRow}>
            <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={editing} onEdit={() => fx.pickChar(c.key, "bust")} onView={() => viewAt(FRAME_PIC.bust(charName(c)))} className={styles.castBust} />
            <span className={styles.castName}>{shown(c)}</span>
            <span className={styles.castH}>{c.h}cm</span>
          </div>
        ))}
      </div>
      {extras}
    </aside>
  );
}
