"use client";

/**
 * 페어틀 ① 기본형(자료집 — 시안 5-3 PC · 5-4 폰).
 *
 * 첫 화면: 메인 페어 그림이 화면 가득(천천히 다가오는 움직임 · [모션 끄기]로 멈춤) + 위 줄(← 페어 목록 · 편집 · ‹ 이전 · 다음 › ·
 *   [밝게 / 어둡게 보기] · [원본 한 번에 받기] · [이미지로 저장] · [모션 끄기] — 폰은 ⋯ 더 보기 안) +
 *   아래: 페어 색 띠 · PAIR NO. · SINCE · #태그 · 페어 이름 · 영문 부제 · 한 줄 소개 · 캐릭터 카드(누르면 옆 프로필 칸).
 * 아래: 캐릭터마다(전신 3:5 · CHARACTER · 이름 · 키 · 성별 · 특징 · 머리 / 눈 / 포인트 색 · 대사 · 그릴 때 참고) ·
 *   HEIGHT(키재기 눈금) · RELATION(관계 · 관계 줄 · 메모) · SD · EXTRA(누르면 원본).
 * 밝게 / 어둡게: 처음 모습은 페어마다(by_frame.full.dark) — 보는 사람이 바꾸면 이 화면에서만, 쓴 사람이 편집 중에 바꾸면 처음 모습도 바뀌어요.
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_LIMITS } from "@/lib/config/limits";
import { charName, heightNum, PAIR_RATIO, type CharKey } from "@/lib/data/pair";
import { fullOf } from "@/lib/data/pairFrames";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FRAME_TOP, FULL } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FrameMenu } from "../FrameMenu";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import { Heights, Relations, RemoveChar } from "../shared";
import type { FrameCtx } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./full.module.css";
import { FullChar } from "./FullChar";

export function Full({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, tags, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const saved = fullOf(p.by_frame).dark;
  const [dark, setDark] = useState(saved);
  const [was, setWas] = useState(saved);
  if (saved !== was) {
    setWas(saved);
    setDark(saved);
  }
  const [panel, setPanel] = useState<CharKey | null>(null);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const all = pairImages(p);
  const viewAt = (label: string) =>
    ctx.view(
      all,
      Math.max(
        0,
        all.findIndex((x) => x.label === label),
      ),
    );
  const heights = p.chars.map((c) => heightNum(c.h)).filter((h) => h > 0);
  const diff = heights.length
    ? Math.round(Math.max(...heights) - Math.min(...heights))
    : 0;
  const tagText = tags.map((t) => `#${t}`).join(" ");
  const toggleDark = () => {
    const v = !dark;
    setDark(v);
    if (editing)
      ctx.setPair((x) => ({
        ...x,
        by_frame: { ...x.by_frame, full: { dark: v } },
      }));
  };
  const modeWord = dark ? FRAME_TOP.light : FRAME_TOP.dark;
  const pc = p.card.color;
  // 캐릭터를 빼면 열린 프로필 칸도 닫혀요(그 캐릭터가 없으면 안 그림)
  const cur = panel ? (p.chars.find((c) => c.key === panel) ?? null) : null;

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-dark={dark ? "1" : "0"}
      data-motion={tools.motionOff ? "off" : "on"}
      data-editing={editing ? "1" : "0"}
      style={
        {
          ["--pc" as string]: pc,
          ["--fn" as string]: ctx.font.name,
          fontFamily: ctx.font.body,
        } as CSSProperties
      }
      data-testid="frame-full"
    >
      <section className={styles.hero}>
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
          className={styles.art}
          testId="frame-main"
        />
        <div className={styles.shade} aria-hidden="true" />

        <div className={styles.top} data-noshot="">
          <Link
            href={ROUTES.board(ctx.board.id)}
            className={styles.gb}
            aria-label={narrow ? FRAME_TOP.backAria : undefined}
          >
            {narrow ? "←" : FRAME_TOP.back}
          </Link>
          <div className={styles.topRight}>
            <span className={styles.ctl}>{ctx.ctl}</span>
            {narrow ? (
              <button
                type="button"
                className={styles.gb}
                aria-label={FRAME_TOP.more}
                onClick={(e) => setMenuAt(e.currentTarget)}
              >
                ⋯
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={styles.gb}
                  onClick={toggleDark}
                >
                  {modeWord}
                </button>
                <button
                  type="button"
                  className={styles.gb}
                  onClick={tools.dl}
                  aria-disabled={tools.busy}
                >
                  {FRAME_TOP.dl}
                </button>
                <button
                  type="button"
                  className={styles.gb}
                  onClick={tools.shot}
                  aria-disabled={tools.busy}
                >
                  {FRAME_TOP.saveImg}
                </button>
                <button
                  type="button"
                  className={styles.gb}
                  onClick={tools.toggleMotion}
                  aria-pressed={tools.motionOff}
                >
                  {tools.motionOff ? FRAME_TOP.motionOn : FRAME_TOP.motionOff}
                </button>
              </>
            )}
          </div>
        </div>

        <div className={styles.heroBottom}>
          <div className={styles.heroText}>
            <span className={styles.band} aria-hidden="true" />
            <span className={styles.lab}>
              {FULL.pairNo}
              <Field
                value={p.no}
                onCommit={(v) => fx.patch({ no: v.trim() })}
                label={PAIRTAB.noAria}
                placeholder="01"
                editing={editing}
                size={3}
                maxLength={PAIR_LIMITS.short}
              />
              {FULL.since}
              <Field
                value={p.since}
                onCommit={(v) => fx.patch({ since: v.trim() })}
                label={PAIRTAB.sinceAria}
                placeholder={PAIRTAB.sincePh}
                editing={editing}
                size={11}
                maxLength={PAIR_LIMITS.since}
              />
              {(editing || tagText) && " · "}
              <Field
                value={tagText}
                onCommit={fx.setTags}
                label={PAIRTAB.tagsAria}
                placeholder={PAIRTAB.tagsPh}
                editing={editing}
                size={10}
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
            <span className={styles.sub}>
              <Field
                value={p.sub}
                onCommit={(v) => fx.patch({ sub: v })}
                label={PAIRTAB.sub}
                placeholder="[PAIR NAME]"
                editing={editing}
                size={12}
                maxLength={PAIR_LIMITS.field}
              />
            </span>
            <p className={styles.intro}>
              <Field
                value={p.intro}
                onCommit={(v) => fx.patch({ intro: v })}
                label={PAIRTAB.intro}
                placeholder="[페어 한 줄 소개]"
                editing={editing}
                size={14}
                maxLength={PAIR_LIMITS.field}
              />
            </p>
          </div>
          <div className={styles.cards}>
            {p.chars.map((c) => (
              <div key={c.key} className={styles.cardWrap}>
                <button
                  type="button"
                  className={styles.card}
                  aria-expanded={panel === c.key}
                  aria-label={FULL.openProfile(charName(c))}
                  onClick={() => setPanel(panel === c.key ? null : c.key)}
                >
                  <FramePic
                    img={c.bust?.img}
                    ratio={1}
                    crop={c.bust?.crop}
                    label={FRAME_PIC.bust(charName(c))}
                    editing={false}
                    className={styles.cardBust}
                    style={{ borderLeftColor: c.point }}
                  />
                  <span className={styles.cardText}>
                    <strong>{c.name.trim() || `[캐릭터 ${c.key}]`}</strong>
                    <span>
                      {c.h}cm{c.sex.trim() ? ` · ${c.sex}` : ""}
                    </span>
                  </span>
                  <span className={styles.cardGo} aria-hidden="true">
                    ›
                  </span>
                </button>
                {editing && (
                  <button
                    type="button"
                    className={styles.cardPic}
                    aria-label={FRAME_PIC.edit(FRAME_PIC.bust(charName(c)))}
                    onClick={() => fx.pickChar(c.key, "bust")}
                  >
                    <Icon name="image" size={14} />
                  </button>
                )}
                <RemoveChar
                  c={c}
                  fx={fx}
                  editing={editing}
                  className={styles.cardRm}
                />
              </div>
            ))}
            {editing && fx.canAdd && (
              <button
                type="button"
                className={[fs.eadd, styles.addOnArt].join(" ")}
                onClick={fx.addChar}
              >
                {FULL.addChar}
              </button>
            )}
          </div>
        </div>
        <span className={styles.scroll} aria-hidden="true">
          {FULL.scroll}
        </span>

        {cur && (
          <aside
            className={styles.panel}
            role="dialog"
            aria-label={FULL.profile(charName(cur))}
            style={{ borderColor: cur.point }}
            data-testid="frame-full-panel"
            onKeyDown={(e) => e.key === "Escape" && setPanel(null)}
          >
            <div className={styles.panelHead}>
              <span className={styles.lab}>{FULL.character(cur.key)}</span>
              <button
                type="button"
                className={styles.gb}
                onClick={() => setPanel(null)}
                aria-label={FULL.close}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className={styles.panelPics}>
              <FramePic
                img={cur.full?.img}
                ratio={PAIR_RATIO.full}
                crop={cur.full?.crop}
                label={FRAME_PIC.full(charName(cur))}
                editing={false}
                onView={() => viewAt(FRAME_PIC.full(charName(cur)))}
              />
              <div className={styles.panelWho}>
                <FramePic
                  img={cur.bust?.img}
                  ratio={1}
                  crop={cur.bust?.crop}
                  label={FRAME_PIC.bust(charName(cur))}
                  editing={false}
                  onView={() => viewAt(FRAME_PIC.bust(charName(cur)))}
                  className={styles.panelBust}
                />
                <strong className={styles.panelName}>
                  {cur.name.trim() || `[캐릭터 ${cur.key}]`}
                </strong>
                <span className={styles.soft}>
                  {cur.h}cm{cur.sex.trim() ? ` · ${cur.sex}` : ""}
                </span>
              </div>
            </div>
            {cur.feats.some((f) => f.trim()) && (
              <table className={styles.tb}>
                <tbody>
                  <tr>
                    <th>{FULL.feats}</th>
                    <td>{cur.feats.filter((f) => f.trim()).join(" · ")}</td>
                  </tr>
                </tbody>
              </table>
            )}
            {cur.line.trim() && (
              <div className={styles.bub}>&quot;{cur.line}&quot;</div>
            )}
            {cur.note.trim() && (
              <div className={styles.note}>
                <span className={styles.lab}>{FULL.note}</span>
                <br />
                {cur.note}
              </div>
            )}
          </aside>
        )}
      </section>

      <div className={styles.body}>
        <div className={styles.chars}>
          {p.chars.map((c) => (
            <FullChar key={c.key} c={c} editing={editing} narrow={narrow} fx={fx} viewAt={viewAt} />
          ))}
          {editing && fx.canAdd && (
            <button
              type="button"
              className={[fs.eadd, styles.addWide].join(" ")}
              onClick={fx.addChar}
            >
              {FULL.addChar}
            </button>
          )}
        </div>

        <div className={styles.two}>
          <section>
            <div className={styles.lab} style={{ marginBottom: 10 }}>
              {FULL.heightHead(diff)}
            </div>
            <Heights chars={p.chars} editing={editing} fx={fx} />
          </section>
          <section>
            <div className={styles.lab} style={{ marginBottom: 10 }}>
              {FULL.relation}
            </div>
            <Relations p={p} editing={editing} fx={fx} />
          </section>
        </div>

        {(editing || p.extras.length > 0) && (
          <section>
            <div className={styles.lab} style={{ marginBottom: 10 }}>
              {narrow ? FULL.extrasM : FULL.extras}
            </div>
            <div className={styles.extras}>
              {p.extras.map((x, i) => (
                <div
                  key={i}
                  className={styles.extra}
                  data-testid="frame-full-extra"
                >
                  <FramePic
                    img={x.img}
                    ratio={1}
                    crop={x.crops.sq}
                    label={FRAME_PIC.extra(x.label, i)}
                    editing={editing}
                    onEdit={() => fx.pickExtra(i)}
                    onView={() => viewAt(FRAME_PIC.extra(x.label, i))}
                  />
                  {editing && (
                    <button
                      type="button"
                      className={[fs.erm, styles.extraRm].join(" ")}
                      aria-label={FULL.extraRemove}
                      onClick={() => fx.removeExtra(i)}
                    >
                      <Icon name="close" size={12} />
                    </button>
                  )}
                </div>
              ))}
              {editing && p.extras.length < PAIR_LIMITS.extras && (
                <button
                  type="button"
                  className={[fs.eadd, styles.extraAdd].join(" ")}
                  onClick={() => fx.pickExtra(null)}
                >
                  {FULL.addExtra}
                </button>
              )}
            </div>
          </section>
        )}
      </div>

      {narrow && (
        <FrameMenu
          open={!!menuAt}
          anchor={menuAt}
          onClose={() => setMenuAt(null)}
          tools={tools}
          motion
          narrow
          first={
            <button
              type="button"
              role="menuitem"
              className={fs.menuItem}
              onClick={() => {
                setMenuAt(null);
                toggleDark();
              }}
            >
              {modeWord}
            </button>
          }
        />
      )}
    </div>
  );
}
