"use client";

/**
 * 페어틀 ⑤ RPG 정보창(시안 5-11 PC · 5-12 폰).
 *
 * 위 줄: ← 페어 목록 · 파티 이름 창(비면 "PARTY · 페어 이름") · 편집 묶음 · [처음부터 보기] · [모션 끄기] · ⋯(원본 한 번에 받기 · 이미지로 저장) ·
 *   [자료로 보기] / 폰: ← · 파티 이름 · 편집 묶음 · ↻(처음부터 보기 · 모션 끄기 · 원본 받기 · 이미지로 저장) · [자료].
 * 파티 줄: 캐릭터 단추(흉상 · 이름 · 게이지 — 누르면 그 캐릭터) · [+ 캐릭터 추가] · 함께한 날 D+(시작한 날에서 저절로 — 확정 2026-12-03) · #태그.
 * 왼쪽 창: 고른 캐릭터의 전신(누르면 원본). 오른쪽 창: 탭 [프로필](흉상 · 이름 · CLASS · Lv. · 키 · 성별 · 능력치 · 특징 · 색 · 참고) /
 *   [대사](RPG 대화창 — 글자가 한 자씩 · ▼) / [그림](이 틀에 넣은 그림만 · 0장이면 빈칸 — 고침 2026-12-03).
 * SD 토큰(PC 오른쪽 아래 · 둥실둥실 — 편집 중엔 숨고 [SD]로 넣어요). 폰에는 시안처럼 SD 토큰이 없어요.
 * 창이 열리는 움직임 · 게이지 채움 · 글자 한 자씩 · SD 토큰은 [처음부터 보기]로 다시, [모션 끄기]로 멈춰요.
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_LIMITS } from "@/lib/config/limits";
import { charName, PAIR_RATIO, pairDays, type CharKey, type PairData } from "@/lib/data/pair";
import { FRAME_DEFAULTS2, FRAME_RATIO2, readRpg, type RpgChar, type RpgFrame } from "@/lib/data/pairFrames2";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FRAME_TOP, FULL, RPG, STREAM } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import type { PickRequest } from "../../edit/PairTab";
import { FrameMenu } from "../FrameMenu";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import { RemoveChar } from "../shared";
import type { FrameCtx } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import { RpgArt, RpgProfile, RpgTalk } from "./RpgTabs";
import fs from "../frame.module.css";
import styles from "./rpg.module.css";

export const rpgOf = (b: PairData["by_frame"]): RpgFrame => b.rpg ?? FRAME_DEFAULTS2.rpg();

/** SD 토큰 넣기(편집 줄 [SD] · 편집 설정 창 — PairPlace가 불러요) */
export function rpgSdRequest(p: PairData, setPair: (fn: (p: PairData) => PairData) => void): PickRequest {
  const sd = rpgOf(p.by_frame).sd;
  return {
    title: RPG.sdSet,
    slots: [{ key: "one", label: "1:1", ratio: FRAME_RATIO2.sd }],
    value: sd ? { img: sd.img, crops: sd.crops } : null,
    onPick: (v) => setPair((x) => ({ ...x, by_frame: { ...x.by_frame, rpg: { ...rpgOf(x.by_frame), sd: { img: v.img, crops: v.crops } } } })),
  };
}

export type RpgTab = "profile" | "talk" | "art";

export function Rpg({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, tags, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const rf = rpgOf(p.by_frame);
  const [pick, setPick] = useState<CharKey>(p.chars[0]!.key);
  const [tab, setTab] = useState<RpgTab>("profile");
  const [run, setRun] = useState(0);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const cur = p.chars.find((c) => c.key === pick) ?? p.chars[0]!;
  const all = pairImages(p);
  const viewAt = (label: string) => ctx.view(all, Math.max(0, all.findIndex((x) => x.label === label)));
  const set = (fn: (r: RpgFrame) => RpgFrame) =>
    ctx.setPair((x) => ({ ...x, by_frame: { ...x.by_frame, rpg: readRpg(fn(rpgOf(x.by_frame)), x.chars.map((c) => c.key)) } }));
  const setChar = (k: CharKey, fn: (c: RpgChar) => RpgChar) => set((r) => ({ ...r, chars: { ...r.chars, [k]: fn(r.chars[k] ?? FRAME_DEFAULTS2.rpgChar()) } }));
  const days = pairDays(p, ctx.post.created_at);
  const partyText = rf.party.trim() || RPG.party(title);

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-motion={tools.motionOff ? "off" : "on"}
      data-editing={editing ? "1" : "0"}
      style={{ ["--fn" as string]: ctx.font.name, fontFamily: ctx.font.body } as CSSProperties}
      data-testid="frame-rpg"
    >
      <header className={styles.top} data-noshot="">
        <Link href={ROUTES.board(ctx.board.id)} className={narrow ? styles.ib : styles.back} aria-label={narrow ? FRAME_TOP.backAria : undefined}>
          <Icon name="arrowLeft" size={narrow ? 18 : 14} />
          {!narrow && FRAME_TOP.back.replace("← ", "")}
        </Link>
        <div className={[styles.win, styles.party, styles.ani].join(" ")} style={{ ["--d" as string]: "0s" }} key={`p${run}`}>
          {editing ? <Field value={rf.party} onCommit={(v) => set((r) => ({ ...r, party: v }))} label={RPG.partyAria} placeholder={RPG.party(title)} editing size={14} maxLength={PAIR_LIMITS.field} /> : partyText}
        </div>
        <div className={styles.tools}>
          <span className={styles.ctl}>{ctx.ctl}</span>
          {!editing && !narrow && (
            <>
              <button type="button" className={styles.btn} onClick={() => setRun((n) => n + 1)}>
                {RPG.replay}
              </button>
              <button type="button" className={styles.btn} onClick={tools.toggleMotion}>
                {tools.motionOff ? FRAME_TOP.motionOn : FRAME_TOP.motionOff}
              </button>
              <button type="button" className={styles.btn} aria-label={FRAME_TOP.menu} onClick={(e) => setMenuAt(e.currentTarget)}>
                ⋯
              </button>
            </>
          )}
          {!editing && narrow && (
            <button type="button" className={styles.ib} aria-label={RPG.motionMenu} aria-expanded={!!menuAt} onClick={(e) => setMenuAt(e.currentTarget)}>
              <Icon name="replay" size={18} />
            </button>
          )}
          {!editing && (
            <Link href={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`} className={narrow ? styles.ibText : styles.asData}>
              {narrow ? RPG.asDataM : RPG.asData}
            </Link>
          )}
        </div>
      </header>

      <div key={run} className={styles.body}>
        <div className={styles.partyRow}>
          <div className={styles.chars} style={{ ["--cc" as string]: String(Math.min(p.chars.length, 3)) }}>
            {p.chars.map((c) => (
              <div key={c.key} className={styles.charWrap}>
                <RemoveChar c={c} fx={fx} editing={editing} className={styles.charRm} />
                <button type="button" className={[styles.ch, styles.ani].join(" ")} style={{ ["--d" as string]: ".15s" }} aria-pressed={c.key === cur.key} aria-label={RPG.pickChar(charName(c))} onClick={() => setPick(c.key)}>
                  <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={false} className={styles.chBust} style={{ borderColor: c.point }} />
                  <span className={styles.chText}>
                    <strong>{c.name.trim() || `[캐릭터 ${c.key}]`}</strong>
                    <span className={styles.gauge} aria-hidden="true">
                      <i style={{ width: "100%", background: "#ff8fb0" }} />
                    </span>
                  </span>
                </button>
                {editing && (
                  <button type="button" className={styles.chPic} aria-label={FRAME_PIC.edit(FRAME_PIC.bust(charName(c)))} onClick={() => fx.pickChar(c.key, "bust")}>
                    <Icon name="image" size={14} />
                  </button>
                )}
              </div>
            ))}
            {editing && fx.canAdd && (
              <button type="button" className={[fs.eadd, styles.addChar].join(" ")} onClick={fx.addChar}>
                {FULL.addChar}
              </button>
            )}
          </div>
          {!narrow && (
            <span className={styles.together}>
              {RPG.together(days)}
              {editing ? (
                <>
                  {" · "}
                  {STREAM.since} <Field value={p.since} onCommit={(v) => fx.patch({ since: v.trim() })} label={STREAM.since} placeholder={PAIRTAB.sincePh} editing size={10} maxLength={PAIR_LIMITS.since} />
                  {" · "}
                  <Field value={tags.map((t) => `#${t}`).join(" ")} onCommit={fx.setTags} label={PAIRTAB.tagsAria} placeholder={PAIRTAB.tagsPh} editing size={8} />
                </>
              ) : (
                tags.map((t) => ` · #${t}`).join("")
              )}
            </span>
          )}
        </div>

        <div className={styles.grid}>
          <div className={[styles.win, styles.fullWin, styles.ani].join(" ")} style={{ ["--d" as string]: ".3s" }}>
            <FramePic
              img={cur.full?.img}
              ratio={narrow ? 4 / 5 : PAIR_RATIO.full}
              crop={cur.full?.crop}
              fill={narrow}
              label={FRAME_PIC.full(charName(cur))}
              editing={editing}
              onEdit={() => fx.pickChar(cur.key, "full")}
              onView={() => viewAt(FRAME_PIC.full(charName(cur)))}
              emptyText={PAIRTAB.fullEmpty(cur.key)}
              className={styles.full}
              style={{ borderTopColor: cur.point, aspectRatio: narrow ? "4 / 5" : "3 / 5" }}
              testId="frame-rpg-full"
            />
          </div>

          <div className={[styles.win, styles.ani].join(" ")} style={{ ["--d" as string]: ".45s" }}>
            <div className={styles.tabs}>
              {(["profile", "talk", "art"] as const).map((t) => (
                <button key={t} type="button" className={styles.tab} aria-pressed={tab === t} onClick={() => setTab(t)}>
                  {RPG.tabs[t]}
                </button>
              ))}
            </div>
            {tab === "profile" && <RpgProfile ctx={ctx} fx={fx} c={cur} rc={rf.chars[cur.key] ?? FRAME_DEFAULTS2.rpgChar()} setChar={(fn) => setChar(cur.key, fn)} viewAt={viewAt} />}
            {tab === "talk" && <RpgTalk ctx={ctx} fx={fx} c={cur} rf={rf} setChar={setChar} />}
            {tab === "art" && <RpgArt ctx={ctx} rf={rf} set={set} />}
          </div>
        </div>
      </div>

      {!narrow && !editing && rf.sd && (
        <FramePic key={`sd${run}`} img={rf.sd.img} ratio={1} crop={rf.sd.crops.one} label={FRAME_PIC.sd} editing={false} onView={() => viewAt(FRAME_PIC.sd)} className={styles.sd} testId="frame-rpg-sd" />
      )}

      <FrameMenu
        open={!!menuAt}
        anchor={menuAt}
        onClose={() => setMenuAt(null)}
        tools={tools}
        narrow={narrow}
        motion={narrow}
        first={
          narrow ? (
            <button
              type="button"
              role="menuitem"
              className={fs.menuItem}
              onClick={() => {
                setMenuAt(null);
                setRun((n) => n + 1);
              }}
            >
              {RPG.replay}
            </button>
          ) : null
        }
      />
    </div>
  );
}
