"use client";

/**
 * 페어틀 ③ 스트리밍풍(시안 5-7 PC · 5-8 폰).
 *
 * 위 줄: ← 페어 목록 · 홈 이름(로고 자리) · 출연 / 회차 / 명대사 / 관계(그 칸으로) · 편집 묶음 · ⋯(자료로 보기 · 원본 한 번에 받기 · 이미지로 저장).
 * 첫 화면: 메인 페어 그림(오른쪽에 인물) · 작은 글(PAIR ORIGINAL) · 페어 이름 · 정보 칩(궁합 · 연도 · 등급 · #태그 · D+함께한 날) ·
 *   소개 글 · [보기](회차 그림을 원본으로) · [상세 정보](캐릭터 A) · 출연: 캐릭터 이름.
 * 아래: 출연(흉상 동그라미 · 누르면 상세 정보) · 회차(그림 16:9 · N화 · 제목 · 설명) · 명대사(말한 사람 색 띠) · 관계.
 * 정보 칩 · 소개 글 · 회차 · 명대사는 틀에만 있는 칸(D5 7-5). 시안의 회차 진행 막대(예시 값)는 옮기지 않았어요.
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { PAIR_LIMITS } from "@/lib/config/limits";
import {
  charName,
  PAIR_RATIO,
  pairDays,
  sinceText,
  type CharKey,
} from "@/lib/data/pair";
import { FRAME_RATIO, streamOf, type StreamFrame } from "@/lib/data/pairFrames";
import { PAIR_FRAME_LIMITS } from "@/lib/config/limits";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FRAME_TOP, FULL, STREAM } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FrameMenu } from "../FrameMenu";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import { Relations, RemoveChar } from "../shared";
import type { FrameCtx, ViewImg } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./stream.module.css";
import { StreamInfo } from "./StreamInfo";

export function Stream({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, tags, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const toast = useToast();
  const sf = streamOf(p.by_frame);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const [info, setInfo] = useState<CharKey | null>(null);
  const all = pairImages(p);
  const viewAt = (label: string) =>
    ctx.view(
      all,
      Math.max(
        0,
        all.findIndex((x) => x.label === label),
      ),
    );
  const set = (fn: (s: StreamFrame) => StreamFrame) =>
    ctx.setPair((x) => ({
      ...x,
      by_frame: { ...x.by_frame, stream: fn(streamOf(x.by_frame)) },
    }));
  const epImgs: ViewImg[] = sf.eps.flatMap((e, i) =>
    e.img ? [{ img: e.img.img, label: e.t.trim() || FRAME_PIC.ep(i + 1) }] : [],
  );
  const names = p.chars.map((c) => c.name.trim() || `[캐릭터 ${c.key}]`);
  const year = sf.year.trim() || sinceText(p, ctx.post.created_at).slice(0, 4);
  const days = pairDays(p, ctx.post.created_at);
  const cur = info ? (p.chars.find((c) => c.key === info) ?? null) : null;

  function play() {
    if (epImgs.length) ctx.view(epImgs, 0);
    else if (all.length) ctx.view(all, 0);
    else toast.show(STREAM.noArt);
  }
  function pickEp(i: number | null) {
    const e = i === null ? null : sf.eps[i]!;
    ctx.pick({
      title: i === null ? STREAM.addEp.replace("+ ", "") : FRAME_PIC.ep(i + 1),
      slots: [{ key: "one", label: "16:9", ratio: FRAME_RATIO.ep }],
      value: e?.img ? { img: e.img.img, crops: e.img.crops } : null,
      onPick: (v) =>
        set((s) => ({
          ...s,
          eps:
            i === null
              ? [
                  ...s.eps,
                  { img: { img: v.img, crops: v.crops }, t: "", d: "" },
                ].slice(0, PAIR_FRAME_LIMITS.eps)
              : s.eps.map((x, j) =>
                  j === i ? { ...x, img: { img: v.img, crops: v.crops } } : x,
                ),
        })),
    });
  }
  const navTo = (id: string) =>
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" });

  const chips = (
    <div className={styles.chips}>
      {(editing || sf.compat.trim()) && (
        <span className={styles.compat}>
          <Field
            value={sf.compat}
            onCommit={(v) => set((s) => ({ ...s, compat: v }))}
            label="궁합"
            placeholder={STREAM.compat}
            editing={editing}
            size={6}
            maxLength={PAIR_LIMITS.field}
          />
        </span>
      )}
      <span>
        {editing ? (
          <Field
            value={sf.year}
            onCommit={(v) => set((s) => ({ ...s, year: v }))}
            label="연도"
            placeholder={year || STREAM.year}
            editing
            size={4}
            maxLength={PAIR_LIMITS.field}
          />
        ) : (
          year
        )}
      </span>
      {(editing || sf.rate.trim()) && (
        <span className={styles.rate}>
          <Field
            value={sf.rate}
            onCommit={(v) => set((s) => ({ ...s, rate: v }))}
            label="등급"
            placeholder={STREAM.rate}
            editing={editing}
            size={3}
            maxLength={PAIR_LIMITS.field}
          />
        </span>
      )}
      {editing ? (
        <span>
          <Field
            value={tags.map((t) => `#${t}`).join(" ")}
            onCommit={fx.setTags}
            label={PAIRTAB.tagsAria}
            placeholder={PAIRTAB.tagsPh}
            editing
            size={8}
          />
        </span>
      ) : (
        tags.map((t) => <span key={t}>#{t}</span>)
      )}
      {editing ? (
        <span className={styles.sinceChip}>
          D+{days} · {STREAM.since}{" "}
          <Field value={p.since} onCommit={(v) => fx.patch({ since: v.trim() })} label={STREAM.since} placeholder={PAIRTAB.sincePh} editing size={10} maxLength={PAIR_LIMITS.since} />
        </span>
      ) : (
        !narrow && <span>D+{days}</span>
      )}
    </div>
  );

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-motion={tools.motionOff ? "off" : "on"}
      style={
        {
          ["--pc" as string]: p.card.color,
          ["--fn" as string]: ctx.font.name,
          fontFamily: ctx.font.body,
        } as CSSProperties
      }
      data-testid="frame-stream"
    >
      <header className={styles.header} data-noshot="">
        <Link
          href={ROUTES.board(ctx.board.id)}
          className={narrow ? styles.ib : styles.navLink}
          aria-label={narrow ? FRAME_TOP.backAria : undefined}
        >
          {narrow ? "←" : FRAME_TOP.back}
        </Link>
        <strong className={styles.logo}>{ctx.homeName}</strong>
        {!narrow && (
          <nav className={styles.nav}>
            {(["cast", "ep", "quote", "rel"] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={styles.navLink}
                onClick={() => navTo(`st-${k}`)}
              >
                {STREAM.nav[k]}
              </button>
            ))}
          </nav>
        )}
        <span className={styles.ctl}>{ctx.ctl}</span>
        <button
          type="button"
          className={narrow ? styles.ib : styles.navLink}
          style={{ fontSize: 20 }}
          aria-label={FRAME_TOP.menu}
          onClick={(e) => setMenuAt(e.currentTarget)}
        >
          ⋯
        </button>
      </header>

      <section className={styles.hero}>
        <div className={styles.heroArt}>
          <FramePic
            img={p.main?.img}
            ratio={narrow ? PAIR_RATIO.mainMob : PAIR_RATIO.mainPc}
            crop={narrow ? p.main?.crops.mob : p.main?.crops.pc}
            fill
            label={FRAME_PIC.main}
            editing={editing}
            onEdit={fx.pickMain}
            onView={() => viewAt(FRAME_PIC.main)}
            emptyText={narrow ? PAIRTAB.mainEmptyM : PAIRTAB.mainEmpty}
            className={styles.heroPic}
            testId="frame-main"
          />
          <div className={styles.heroShade} aria-hidden="true" />
          <div className={styles.heroText}>
            <span className={styles.label}>
              <Field
                value={sf.label}
                onCommit={(v) => set((s) => ({ ...s, label: v }))}
                label="작은 글"
                placeholder={STREAM.label}
                editing={editing}
                size={12}
                maxLength={PAIR_LIMITS.field}
              />
            </span>
            <h1 className={styles.name}>
              <Field
                value={title}
                onCommit={(v) => ctx.commit({ title: v })}
                label={PAIRTAB.name}
                editing={editing}
                size={8}
              />
            </h1>
            {chips}
            {!narrow && (editing || sf.intro.trim()) && (
              <p className={styles.intro}>
                <Field
                  value={sf.intro}
                  onCommit={(v) => set((s) => ({ ...s, intro: v }))}
                  label="소개 글"
                  placeholder={STREAM.intro}
                  editing={editing}
                  multiline
                  maxLength={PAIR_LIMITS.memo}
                />
              </p>
            )}
            <div className={styles.btns}>
              <button
                type="button"
                className={[styles.pb, styles.play].join(" ")}
                onClick={play}
              >
                <Icon name="play" size={20} />
                {STREAM.play}
              </button>
              <button
                type="button"
                className={[styles.pb, styles.info].join(" ")}
                onClick={() => setInfo(p.chars[0]!.key)}
              >
                <Icon name="info" size={20} />
                {narrow ? STREAM.infoM : STREAM.info}
              </button>
            </div>
            {!narrow && (
              <span className={styles.castLine}>
                {STREAM.castBy} <span>{names.join(", ")}</span>
              </span>
            )}
          </div>
        </div>
      </section>

      <div className={styles.body}>
        {narrow && (
          <p className={styles.introM}>
            {(editing || sf.intro.trim()) && (
              <Field
                value={sf.intro}
                onCommit={(v) => set((s) => ({ ...s, intro: v }))}
                label="소개 글"
                placeholder={STREAM.introM}
                editing={editing}
                multiline
                maxLength={PAIR_LIMITS.memo}
              />
            )}
            {(editing || sf.intro.trim()) && <br />}
            <span className={styles.dim}>
              {STREAM.castBy} {names.join(", ")}
            </span>
          </p>
        )}

        <section className={styles.row} id="st-cast">
          <h2>{STREAM.nav.cast}</h2>
          <div className={styles.cast}>
            {p.chars.map((c) => (
              <div key={c.key} className={styles.castItem}>
                <RemoveChar
                  c={c}
                  fx={fx}
                  editing={editing}
                  className={styles.castRm}
                />
                <button
                  type="button"
                  className={styles.castBtn}
                  aria-label={STREAM.castOpen(charName(c))}
                  onClick={() => setInfo(c.key)}
                >
                  <FramePic
                    img={c.bust?.img}
                    ratio={1}
                    crop={c.bust?.crop}
                    label={FRAME_PIC.bust(charName(c))}
                    editing={false}
                    className={styles.castPh}
                  />
                  <strong>{c.name.trim() || `[캐릭터 ${c.key}]`}</strong>
                  <span>
                    {c.h}cm{c.sex.trim() ? ` · ${c.sex}` : ""}
                  </span>
                </button>
                {editing && (
                  <button
                    type="button"
                    className={styles.castPic}
                    aria-label={FRAME_PIC.edit(FRAME_PIC.bust(charName(c)))}
                    onClick={() => fx.pickChar(c.key, "bust")}
                  >
                    <Icon name="image" size={14} />
                  </button>
                )}
              </div>
            ))}
            {editing && fx.canAdd && (
              <button
                type="button"
                className={[fs.eadd, styles.castAdd].join(" ")}
                onClick={fx.addChar}
              >
                {FULL.addChar}
              </button>
            )}
          </div>
        </section>

        {(editing || sf.eps.length > 0) && (
          <section className={styles.row} id="st-ep">
            <h2>
              {STREAM.nav.ep}{" "}
              <span className={styles.h2sub}>{STREAM.epSub}</span>
            </h2>
            <div className={styles.eps}>
              {sf.eps.map((e, i) => (
                <div
                  key={i}
                  className={styles.ep}
                  data-testid="frame-stream-ep"
                >
                  {editing && (
                    <button
                      type="button"
                      className={[fs.erm, styles.epRm].join(" ")}
                      aria-label={STREAM.epRemove}
                      onClick={() =>
                        set((s) => ({
                          ...s,
                          eps: s.eps.filter((_, j) => j !== i),
                        }))
                      }
                    >
                      <Icon name="close" size={12} />
                    </button>
                  )}
                  <FramePic
                    img={e.img?.img}
                    ratio={FRAME_RATIO.ep}
                    crop={e.img?.crops.one}
                    label={e.t.trim() || FRAME_PIC.ep(i + 1)}
                    editing={editing}
                    onEdit={() => pickEp(i)}
                    onView={() =>
                      ctx.view(
                        epImgs,
                        Math.max(
                          0,
                          epImgs.findIndex(
                            (x) =>
                              x.label === (e.t.trim() || FRAME_PIC.ep(i + 1)),
                          ),
                        ),
                      )
                    }
                    className={styles.th}
                  />
                  <span className={styles.epText}>
                    <span className={styles.epHead}>
                      <strong>{STREAM.epNo(i + 1)}</strong>
                      <Field
                        value={e.t}
                        onCommit={(v) =>
                          set((s) => ({
                            ...s,
                            eps: s.eps.map((x, j) =>
                              j === i ? { ...x, t: v } : x,
                            ),
                          }))
                        }
                        label={`${STREAM.epNo(i + 1)} 제목`}
                        placeholder={STREAM.epTitle}
                        editing={editing}
                        size={8}
                        maxLength={PAIR_LIMITS.field}
                      />
                    </span>
                    <span className={styles.epDesc}>
                      <Field
                        value={e.d}
                        onCommit={(v) =>
                          set((s) => ({
                            ...s,
                            eps: s.eps.map((x, j) =>
                              j === i ? { ...x, d: v } : x,
                            ),
                          }))
                        }
                        label={`${STREAM.epNo(i + 1)} 설명`}
                        placeholder={STREAM.epDesc}
                        editing={editing}
                        size={12}
                        maxLength={PAIR_LIMITS.field}
                      />
                    </span>
                  </span>
                </div>
              ))}
              {editing && sf.eps.length < PAIR_FRAME_LIMITS.eps && (
                <button
                  type="button"
                  className={[fs.eadd, styles.epAdd].join(" ")}
                  onClick={() => pickEp(null)}
                >
                  {STREAM.addEp}
                </button>
              )}
            </div>
          </section>
        )}

        {(editing || sf.quotes.length > 0) && (
          <section className={styles.row} id="st-quote">
            <h2>{STREAM.nav.quote}</h2>
            <div className={styles.quotes}>
              {sf.quotes.map((q, i) => {
                const who = fx.byKey(q.who);
                return (
                  <figure
                    key={i}
                    className={styles.quote}
                    style={{ borderLeftColor: who.point }}
                    data-testid="frame-stream-quote"
                  >
                    <blockquote>
                      &quot;
                      <Field
                        value={q.t}
                        onCommit={(v) =>
                          set((s) => ({
                            ...s,
                            quotes: s.quotes.map((x, j) =>
                              j === i ? { ...x, t: v } : x,
                            ),
                          }))
                        }
                        label={STREAM.quoteAria}
                        placeholder={STREAM.quotePh}
                        editing={editing}
                        multiline
                        maxLength={PAIR_LIMITS.field}
                      />
                      &quot;
                    </blockquote>
                    <figcaption>
                      —{" "}
                      {editing ? (
                        <>
                          <button
                            type="button"
                            className={styles.swap}
                            aria-label={STREAM.swap}
                            onClick={() =>
                              set((s) => ({
                                ...s,
                                quotes: s.quotes.map((x, j) =>
                                  j === i
                                    ? { ...x, who: fx.nextKey(x.who) }
                                    : x,
                                ),
                              }))
                            }
                          >
                            {fx.nameOf(q.who)} ⇄
                          </button>
                          <button
                            type="button"
                            className={fs.erm}
                            aria-label={STREAM.quoteRemove}
                            onClick={() =>
                              set((s) => ({
                                ...s,
                                quotes: s.quotes.filter((_, j) => j !== i),
                              }))
                            }
                          >
                            <Icon name="close" size={12} />
                          </button>
                        </>
                      ) : (
                        fx.nameOf(q.who)
                      )}
                    </figcaption>
                  </figure>
                );
              })}
              {editing && sf.quotes.length < PAIR_FRAME_LIMITS.quotes && (
                <button
                  type="button"
                  className={fs.eadd}
                  onClick={() =>
                    set((s) => ({
                      ...s,
                      quotes: [...s.quotes, { who: fx.keys[0]!, t: "" }],
                    }))
                  }
                >
                  {STREAM.addQuote}
                </button>
              )}
            </div>
          </section>
        )}

        <section className={styles.row} id="st-rel">
          <h2>{STREAM.nav.rel}</h2>
          <div className={styles.relBox}>
            <Relations p={p} editing={editing} fx={fx} />
          </div>
        </section>
      </div>

      <Dialog
        open={!!cur}
        onClose={() => setInfo(null)}
        title={cur ? STREAM.infoTitle(charName(cur)) : ""}
        wide
        className={styles.infoDlg}
        testId="frame-stream-info"
      >
        {cur && <StreamInfo cur={cur} pair={p} editing={editing} fx={fx} onPick={setInfo} viewAt={viewAt} />}
      </Dialog>

      <FrameMenu
        open={!!menuAt}
        anchor={menuAt}
        onClose={() => setMenuAt(null)}
        tools={tools}
        narrow={narrow}
        asDataHref={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`}
      />
    </div>
  );
}
