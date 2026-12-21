"use client";

/**
 * 페어틀 ② 풀스크린형(시안 5-5 PC · 5-6 폰).
 * 배경 그림이 화면 가득(PC 가로 · 폰 세로 따로 맞춤 — 틀에만 있는 칸) + 오른쪽 위: 페어 이름 · "A X B (외 N명)" · 소개 두 줄(틀에만 있는 칸) ·
 * 오른쪽 아래: 캐릭터 두상(누르면 원본 · PC는 마우스를 올리면 이름) · 왼쪽 위: ← · ⋯ 메뉴(자료로 보기 · 원본 한 번에 받기 · 이미지로 저장 · 모션 끄기) · 편집 묶음.
 * 들어올 때 글과 두상이 차례로 살짝 떠올라요([모션 끄기] · 동작 줄이기면 그대로).
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { PAIR_LIMITS } from "@/lib/config/limits";
import { charName, type PairData } from "@/lib/data/pair";
import { FRAME_RATIO, posterOf, type PosterFrame } from "@/lib/data/pairFrames";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FRAME_TOP, FULL, POSTER } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import type { PickRequest } from "../../edit/PairTab";
import { FrameMenu } from "../FrameMenu";
import { FramePic } from "../FramePic";
import { RemoveChar } from "../shared";
import type { FrameCtx, ViewImg } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./poster.module.css";

/** 배경 그림 넣기 창(편집 줄의 [배경] · 그림 위 ✎가 같이 씀) */
export function posterBgRequest(
  p: PairData,
  setPair: (fn: (p: PairData) => PairData) => void,
): PickRequest {
  const bg = posterOf(p.by_frame).bg;
  return {
    title: FRAME_PIC.bg,
    slots: [
      { key: "pc", label: PAIRTAB.pcSlot, ratio: FRAME_RATIO.posterPc },
      { key: "mob", label: PAIRTAB.mobSlot, ratio: FRAME_RATIO.posterMob },
    ],
    value: bg ? { img: bg.img, crops: bg.crops } : null,
    onPick: (v) =>
      setPair((x) => ({
        ...x,
        by_frame: {
          ...x.by_frame,
          poster: {
            ...posterOf(x.by_frame),
            bg: { img: v.img, crops: v.crops },
          },
        },
      })),
  };
}

/** 두상 칸 크기 · 간격(시안 5-5 SZ · GP — 캐릭터 수마다) */
const HEAD_SZ = [150, 150, 130, 150, 130, 130];
const HEAD_GAP = [34, 34, 24, 34, 24, 24];

export function Poster({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const pf = posterOf(p.by_frame);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const n = p.chars.length;
  const names = p.chars.map((c) => c.name.trim() || `[캐릭터 ${c.key}]`);
  const heads: ViewImg[] = p.chars.flatMap((c) =>
    c.head ? [{ img: c.head.img, label: FRAME_PIC.head(charName(c)) }] : [],
  );
  const setLine = (i: 0 | 1, v: string) =>
    ctx.setPair((x) => {
      const cur: PosterFrame = posterOf(x.by_frame);
      const lines: [string, string] = [...cur.lines];
      lines[i] = v;
      return { ...x, by_frame: { ...x.by_frame, poster: { ...cur, lines } } };
    });
  const sz = narrow ? Math.round(HEAD_SZ[n - 1]! * 0.62) : HEAD_SZ[n - 1]!;
  const gap = narrow ? Math.round(HEAD_GAP[n - 1]! * 0.5) : HEAD_GAP[n - 1]!;
  const bgRatio = narrow ? FRAME_RATIO.posterMob : FRAME_RATIO.posterPc;

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-motion={tools.motionOff ? "off" : "on"}
      style={
        {
          ["--fn" as string]: ctx.font.name,
          fontFamily: ctx.font.body,
        } as CSSProperties
      }
      data-testid="frame-poster"
    >
      <FramePic
        img={pf.bg?.img}
        ratio={bgRatio}
        crop={narrow ? pf.bg?.crops.mob : pf.bg?.crops.pc}
        fill
        label={FRAME_PIC.bg}
        editing={editing}
        onEdit={() => ctx.pick(posterBgRequest(p, ctx.setPair))}
        className={styles.bg}
        testId="frame-poster-bg"
      >
        {!pf.bg && <span className={styles.bgHint}>{POSTER.bgEmpty}</span>}
      </FramePic>
      <div className={styles.shade} aria-hidden="true" />

      <div className={styles.top} data-noshot="">
        <Link
          href={ROUTES.board(ctx.board.id)}
          className={styles.gb}
          aria-label={FRAME_TOP.backAria}
        >
          ←
        </Link>
        <button
          type="button"
          className={styles.gb}
          aria-expanded={!!menuAt}
          aria-label={FRAME_TOP.menu}
          onClick={(e) => setMenuAt(e.currentTarget)}
        >
          ⋯
        </button>
        <span className={styles.ctl}>{ctx.ctl}</span>
      </div>

      <div className={styles.side}>
        <div className={styles.text}>
          <h1 className={[styles.name, styles.in].join(" ")}>
            <Field
              value={title}
              onCommit={(v) => ctx.commit({ title: v })}
              label={PAIRTAB.name}
              editing={editing}
              size={6}
            />
          </h1>
          <span
            className={[styles.cast, styles.in].join(" ")}
            style={{ animationDelay: ".25s" }}
          >
            {POSTER.cast(names)}
          </span>
          {(editing || pf.lines.some((l) => l.trim())) && (
            <p
              className={[styles.lines, styles.in].join(" ")}
              style={{ animationDelay: ".4s" }}
            >
              <Field
                value={pf.lines[0]}
                onCommit={(v) => setLine(0, v)}
                label={narrow ? POSTER.line1M : POSTER.line1}
                editing={editing}
                size={narrow ? 16 : 26}
                maxLength={PAIR_LIMITS.field}
              />
              {(editing || pf.lines[1].trim()) && <br />}
              <Field
                value={pf.lines[1]}
                onCommit={(v) => setLine(1, v)}
                label={POSTER.line2}
                editing={editing}
                size={narrow ? 16 : 22}
                maxLength={PAIR_LIMITS.field}
              />
            </p>
          )}
        </div>

        <div
          className={styles.heads}
          style={{
            gridTemplateColumns: `repeat(${n <= 3 ? 1 : 2}, max-content)`,
            gap,
          }}
        >
          {p.chars.map((c, i) => (
            <div key={c.key} className={styles.headWrap}>
              <FramePic
                img={c.head?.img}
                ratio={1}
                crop={c.head?.crop}
                label={FRAME_PIC.head(charName(c))}
                editing={editing}
                onEdit={() => fx.pickChar(c.key, "head")}
                onView={() =>
                  ctx.view(
                    heads,
                    Math.max(
                      0,
                      heads.findIndex(
                        (h) => h.label === FRAME_PIC.head(charName(c)),
                      ),
                    ),
                  )
                }
                emptyText={POSTER.headEmpty}
                className={[styles.head, styles.in].join(" ")}
                style={{
                  width: sz,
                  height: sz,
                  background: c.point,
                  animationDelay: `${0.55 + i * 0.15}s`,
                }}
                testId="frame-poster-head"
              >
                {!editing && !c.head && (
                  <span className={styles.headHint}>{POSTER.headEmpty}</span>
                )}
                {!narrow && <span className={styles.nm}>{names[i]}</span>}
              </FramePic>
              <RemoveChar
                c={c}
                fx={fx}
                editing={editing}
                className={styles.headRm}
              />
            </div>
          ))}
          {editing && fx.canAdd && (
            <button
              type="button"
              className={[fs.eadd, styles.add].join(" ")}
              onClick={fx.addChar}
            >
              {FULL.addChar}
            </button>
          )}
        </div>
      </div>

      <FrameMenu
        open={!!menuAt}
        anchor={menuAt}
        onClose={() => setMenuAt(null)}
        tools={tools}
        motion
        narrow={narrow}
        asDataHref={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`}
      />
    </div>
  );
}
