"use client";

/**
 * 페어틀 ④ 게임 스토어풍(시안 5-9 PC · 5-10 폰).
 *
 * 위 줄: ← 페어 목록 · 홈 이름 STORE(로고 자리) · 상점 / 라이브러리 / 커뮤니티(꾸밈 글) · 편집 묶음 · [자료로 보기 (기본형)](폰 [자료]).
 * 위: 길 표시(모든 페어 › #태그 › 커뮤 이름 › 페어 이름) · 페어 이름.
 * 미디어 + 요약: 큰 그림(누르면 원본) · 작은 그림 줄(이 틀에 넣은 그림만 — [+ 그림]으로 더하고 빼요 · 0장이면 빈 큰 칸 ·
 *   전신 · 흉상은 아래 권장 사양 · 출연에서 봐요 — 고침 2026-12-03) ·
 *   대표 그림 · 소개 글 · 평가(평가 한 줄 + 사용자 평가 수) · 시작일(시작한 날 · D+ 저절로) · 개발 · 배급 · 참여(캐릭터 이름) · 사용자 태그.
 * 아래: 소장하기 띠([원본 한 번에 받기] · [이미지로 저장]) · 이 페어에 대하여(긴 설명 · 관계) · 권장 사양(캐릭터마다) · 사용자 평가 /
 *   옆 칸: 출연 · 추가 콘텐츠(SD · 추가 그림 — 같이 쓰는 칸). 폰은 한 줄로 쌓고 권장 사양은 캐릭터 단추로 하나씩.
 * 소개 글 · 긴 설명 · 평가 한 줄 · 사용자 태그 · 사용자 평가 · 미디어 그림 · 대표 그림은 틀에만 있는 칸(D5 7-5).
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { charName, inkOn, pairDays, sinceText, type CharKey } from "@/lib/data/pair";
import { FRAME_DEFAULTS2, FRAME_RATIO2, readStore, type StoreFrame } from "@/lib/data/pairFrames2";
import type { Crop, ImageRef } from "@/lib/media/refs";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FRAME_TOP, STORE, STREAM } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { indexOfImg, pairImages } from "../images";
import { Relations } from "../shared";
import type { FrameCtx, ViewImg } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import { StoreAside, StoreReviews, StoreSpec } from "./StoreParts";
import fs from "../frame.module.css";
import styles from "./store.module.css";

/** 미디어 줄의 그림 하나(이 틀에 넣은 그림 — own = 차례) */
type MediaItem = { key: string; img: ImageRef; crop?: Crop; label: string; own: number };

export const storeOf = (b: FrameCtx["pair"]["by_frame"]): StoreFrame => b.store ?? FRAME_DEFAULTS2.store();

export function Store({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, tags, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const sf = storeOf(p.by_frame);
  const [sel, setSel] = useState(0);
  const set = (fn: (s: StoreFrame) => StoreFrame) =>
    ctx.setPair((x) => ({
      ...x,
      by_frame: { ...x.by_frame, store: readStore(fn(storeOf(x.by_frame)), x.chars.map((c) => c.key)) },
    }));
  const days = pairDays(p, ctx.post.created_at);

  function pickMedia(i: number | null) {
    const cur = i === null ? null : sf.media[i]!;
    ctx.pick({
      title: i === null ? FRAME_PIC.media(sf.media.length + 1) : FRAME_PIC.media(i + 1),
      slots: [{ key: "one", label: "16:9", ratio: FRAME_RATIO2.media }],
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) =>
        set((s) => ({
          ...s,
          media: i === null ? [...s.media, { img: v.img, crops: v.crops }].slice(0, PAIR_FRAME_LIMITS.media) : s.media.map((m, j) => (j === i ? { img: v.img, crops: v.crops } : m)),
        })),
    });
  }
  const pickCap = () =>
    ctx.pick({
      title: FRAME_PIC.cap,
      slots: [{ key: "one", label: "460:215", ratio: FRAME_RATIO2.cap }],
      value: sf.cap ? { img: sf.cap.img, crops: sf.cap.crops } : null,
      onPick: (v) => set((s) => ({ ...s, cap: { img: v.img, crops: v.crops } })),
    });

  // 미디어 줄: 이 틀에 넣은 그림만(고침 2026-12-03 — 메인 · 전신 · 흉상 · 추가 그림과 잇지 않아요)
  const items: MediaItem[] = sf.media.map((m, i) => ({ key: `media-${i}`, img: m.img, crop: m.crops.one, label: FRAME_PIC.media(i + 1), own: i }));
  const cur = items[Math.min(sel, Math.max(0, items.length - 1))];
  const viewList: ViewImg[] = items.map((m) => ({ img: m.img, label: m.label }));
  const viewItem = (m: MediaItem) => ctx.view(viewList, Math.max(0, viewList.findIndex((v) => v.label === m.label)));
  // 권장 사양의 전신을 누르면 원본(같이 쓰는 그림 목록에서)
  const showFull = (k: CharKey) => {
    const c = p.chars.find((x) => x.key === k);
    if (!c) return;
    const list = pairImages(p);
    ctx.view(list, indexOfImg(list, FRAME_PIC.full(charName(c))));
  };

  const names = p.chars.map((c) => c.name.trim() || `[캐릭터 ${c.key}]`);
  const comm = p.card.texts.comm?.trim() ?? "";
  const crumbs = [STORE.crumbAll, ...(tags[0] ? [`#${tags[0]}`] : []), ...(comm ? [comm] : []), title];
  const reviews = editing ? sf.reviews : sf.reviews.filter((r) => r.t.trim());

  const tagField = (
    <Field value={tags.map((t) => `#${t}`).join(" ")} onCommit={fx.setTags} label={PAIRTAB.tagsAria} placeholder={PAIRTAB.tagsPh} editing size={10} />
  );

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-motion={tools.motionOff ? "off" : "on"}
      style={{ ["--pc" as string]: p.card.color, ["--onpc" as string]: inkOn(p.card.color), ["--fn" as string]: ctx.font.name, fontFamily: ctx.font.body } as CSSProperties}
      data-testid="frame-store"
    >
      <header className={styles.header} data-noshot="">
        <Link href={ROUTES.board(ctx.board.id)} className={narrow ? styles.ib : styles.back} aria-label={narrow ? FRAME_TOP.backAria : undefined}>
          {narrow ? "←" : FRAME_TOP.back}
        </Link>
        <strong className={styles.logo}>
          {ctx.homeName} <span>{STORE.logo}</span>
        </strong>
        {!narrow && (
          <span className={styles.nav} aria-hidden="true">
            {STORE.nav.map((n) => (
              <span key={n}>{n}</span>
            ))}
          </span>
        )}
        <span className={styles.ctl}>{ctx.ctl}</span>
        {!editing && (
          <Link href={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`} className={narrow ? styles.ibText : styles.asData} aria-label={narrow ? FRAME_TOP.asData : undefined}>
            {narrow ? STORE.asDataM : FRAME_TOP.asData}
          </Link>
        )}
      </header>

      <main className={styles.page}>
        <div>
          <div className={styles.crumb}>
            {editing ? (
              <>
                {STORE.crumbAll} › {tagField} {comm ? `› ${comm} ` : ""}› {title}
              </>
            ) : (
              (narrow ? crumbs.slice(1, -1) : crumbs).join(" › ")
            )}
          </div>
          <h1 className={styles.title}>
            <Field value={title} onCommit={(v) => ctx.commit({ title: v })} label={PAIRTAB.name} editing={editing} size={8} />
          </h1>
        </div>

        <section className={styles.top}>
          <div className={styles.mediaCol}>
            <div id="store-stage" className={styles.stage} data-testid="frame-store-stage">
              {cur ? (
                <FramePic
                  img={cur.img}
                  ratio={FRAME_RATIO2.media}
                  crop={cur.crop}
                  label={cur.label}
                  editing={editing}
                  onEdit={() => pickMedia(cur.own)}
                  onView={() => viewItem(cur)}
                  className={styles.stagePic}
                  style={{ aspectRatio: String(FRAME_RATIO2.media) }}
                />
              ) : editing ? (
                <button type="button" className={styles.stageEmpty} onClick={() => pickMedia(null)}>
                  {STORE.mediaEmptyEdit}
                </button>
              ) : (
                <span className={styles.stageEmpty} aria-hidden="true" />
              )}
              {cur && !editing && (
                <span className={styles.stageHint} aria-hidden="true" data-noshot="">
                  {cur.label} · {STORE.mediaHint}
                </span>
              )}
            </div>
            {(items.length > 1 || editing) && (
              <div className={styles.thumbs}>
                {items.map((m, i) => (
                  <span key={m.key} className={styles.thumbWrap}>
                    <button type="button" className={styles.thumb} aria-pressed={m === cur} aria-label={STORE.mediaPick(m.label)} onClick={() => setSel(i)}>
                      <FramePic img={m.img} ratio={FRAME_RATIO2.media} crop={m.crop} fill label={m.label} editing={false} className={styles.thumbPic} />
                    </button>
                    {editing && (
                      <button
                        type="button"
                        className={[fs.erm, styles.thumbRm].join(" ")}
                        aria-label={STORE.mediaRemoveAt(i + 1)}
                        onClick={() => {
                          set((s) => ({ ...s, media: s.media.filter((_, j) => j !== m.own) }));
                          setSel(0);
                        }}
                      >
                        <Icon name="minus" size={12} />
                      </button>
                    )}
                  </span>
                ))}
                {editing && sf.media.length < PAIR_FRAME_LIMITS.media && (
                  <button type="button" className={[fs.eadd, styles.thumbAdd].join(" ")} onClick={() => pickMedia(null)}>
                    {STORE.addMedia}
                  </button>
                )}
              </div>
            )}
          </div>

          <div className={styles.summary}>
            {!narrow && (sf.cap || p.main || editing) && (
              <FramePic
                img={sf.cap?.img ?? p.main?.img}
                ratio={FRAME_RATIO2.cap}
                crop={sf.cap?.crops.one}
                fill={!sf.cap}
                label={FRAME_PIC.cap}
                editing={editing}
                onEdit={pickCap}
                onView={() => (sf.cap ? ctx.view([{ img: sf.cap.img, label: FRAME_PIC.cap }], 0) : p.main && ctx.view([{ img: p.main.img, label: FRAME_PIC.main }], 0))}
                emptyText={STORE.capEmpty}
                className={styles.cap}
                style={{ aspectRatio: String(FRAME_RATIO2.cap) }}
                testId="frame-store-cap"
              />
            )}
            {(editing || sf.intro.trim()) && (
              <p className={styles.intro}>
                <Field value={sf.intro} onCommit={(v) => set((s) => ({ ...s, intro: v }))} label={STORE.introAria} placeholder={narrow ? STORE.introPhM : STORE.introPh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
              </p>
            )}
            <dl className={styles.meta}>
              {(editing || sf.rating.trim() || sf.reviews.length > 0) && (
                <>
                  <dt>{STORE.rating}</dt>
                  <dd>
                    <span className={styles.pcText}>
                      <Field value={sf.rating} onCommit={(v) => set((s) => ({ ...s, rating: v }))} label={STORE.rating} placeholder={STORE.ratingPh} editing={editing} size={8} maxLength={PAIR_LIMITS.field} />
                    </span>{" "}
                    {!narrow && STORE.ratingCount(sf.reviews.length)}
                  </dd>
                </>
              )}
              <dt>{STORE.since}</dt>
              <dd className={styles.since}>
                {editing ? (
                  <>
                    <Field value={p.since} onCommit={(v) => fx.patch({ since: v.trim() })} label={STREAM.since} placeholder={PAIRTAB.sincePh} editing size={10} maxLength={PAIR_LIMITS.since} /> · D+{days}
                  </>
                ) : (
                  `${sinceText(p, ctx.post.created_at)} · D+${days}`
                )}
              </dd>
              <dt>{STORE.dev}</dt>
              <dd className={styles.pcText}>{names[0]}</dd>
              <dt>{STORE.pub}</dt>
              <dd className={styles.pcText}>{names[1]}</dd>
              {names.slice(2).map((n, i) => (
                <div key={i} className={styles.metaRow}>
                  <dt>{STORE.join}</dt>
                  <dd className={styles.pcText}>{n}</dd>
                </div>
              ))}
            </dl>
            {(editing || sf.utags.length > 0) && (
              <div>
                {!narrow && <div className={styles.small}>{STORE.utags}</div>}
                {editing ? (
                  <Field
                    value={sf.utags.map((t) => `#${t}`).join(" ")}
                    onCommit={(v) =>
                      set((s) => ({
                        ...s,
                        utags: v
                          .split(/\s+/)
                          .map((t) => t.replace(/^#/, "").trim())
                          .filter(Boolean)
                          .filter((t, i, a) => a.indexOf(t) === i),
                      }))
                    }
                    label={STORE.utags}
                    placeholder={STORE.utagsPh}
                    editing
                    size={18}
                  />
                ) : (
                  sf.utags.map((t) => (
                    <span key={t} className={styles.tag}>
                      #{t}
                    </span>
                  ))
                )}
              </div>
            )}
          </div>
        </section>

        <div className={styles.cols}>
          <div className={styles.mainCol}>
            <div className={styles.buy}>
              <strong>
                {STORE.own(title)}
                {narrow ? ` · ${STORE.free}` : ""}
              </strong>
              <div className={styles.buyBtns} data-noshot="">
                {!narrow && <span className={styles.price}>{STORE.free}</span>}
                <button type="button" className={styles.buyBtn} onClick={tools.dl} aria-disabled={tools.busy}>
                  {narrow ? STORE.dlM : FRAME_TOP.dl}
                </button>
                <button type="button" className={[styles.buyBtn, styles.alt].join(" ")} onClick={tools.shot} aria-disabled={tools.busy}>
                  {FRAME_TOP.saveImg}
                </button>
              </div>
            </div>

            <StoreAbout ctx={ctx} sf={sf} set={set} fx={fx} />
            <StoreSpec ctx={ctx} fx={fx} onFull={showFull} />
            <StoreReviews ctx={ctx} fx={fx} reviews={reviews} all={sf.reviews} days={days} set={set} />
          </div>
          <StoreAside ctx={ctx} fx={fx} />
        </div>
      </main>
    </div>
  );
}

function StoreAbout({ ctx, sf, set, fx }: { ctx: FrameCtx; sf: StoreFrame; set: (fn: (s: StoreFrame) => StoreFrame) => void; fx: ReturnType<typeof useFrameEdit> }) {
  const { editing, narrow, pair: p } = ctx;
  return (
    <section>
      <h2 className={styles.h2}>{STORE.about}</h2>
      {(editing || sf.about.trim()) && (
        <p className={styles.about}>
          <Field value={sf.about} onCommit={(v) => set((s) => ({ ...s, about: v }))} label={STORE.about} placeholder={narrow ? STORE.aboutPhM : STORE.aboutPh} editing={editing} multiline maxLength={PAIR_LIMITS.memo} />
        </p>
      )}
      <div className={styles.rels}>
        <RelationsBox p={p} editing={editing} fx={fx} />
      </div>
    </section>
  );
}

function RelationsBox(props: Parameters<typeof Relations>[0]) {
  return <Relations {...props} memo={false} />;
}
