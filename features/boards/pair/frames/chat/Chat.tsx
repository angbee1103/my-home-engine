"use client";

/**
 * 페어틀 ⑥ 메신저 대화형(시안 5-13 PC · 5-14 폰) — 읽기 전용 대화방.
 *
 * 위 줄: ← · 흉상 동그라미(셋까지 + "+N") · 페어 이름 · 사람 수 · "함께한 지 N일"(시작한 날에서 저절로 — 확정 2026-12-03) ·
 *   편집 묶음 · [처음부터 보기] · [모션 끄기] · ⋯(원본 한 번에 받기 · 이미지로 저장) · [자료로 보기] /
 *   폰: ← · 이름 · 편집 묶음 · ↻(처음부터 보기 · 모션 끄기 · 원본 받기 · 이미지로 저장) · ⓘ(대화방 정보).
 * 대화: 날짜 줄(시작한 날 · 처음 만난 날) · 고정 공지 · 대화 줄(말한 사람마다 말풍선 색 · 같은 사람이 이어 말하면 이름 · 흉상은 처음만 ·
 *   첫째 · 셋째 … 캐릭터는 왼쪽, 둘째 · 넷째 …는 오른쪽 · 시각 · 사진) · "○○ 입력 중" · 읽기 전용 입력 칸.
 * 편집 중: 말풍선 · 시각을 눌러 고침 · ↑ ↓ · 빼기 · [+ A 대사] · [+ 사진] · 입력 중 표시 바꾸기 · 끄기 ·
 *   꾸미기(대화방 배경 · 바깥 배경 · 말풍선 색) · [배경].
 * PC 대화창 둘레(바깥)는 단색 또는 사진(고침 2026-12-03) — 폰은 대화방이 화면을 채워 바깥이 없어요.
 * 대화 줄 · 공지 · 입력 중 · 말풍선 색 · 배경 · 바깥 배경 · 사진 · 동영상 칸 · 한 줄 설명 · 대표 그림은 틀에만 있는 칸(D5 7-5).
 */

import Link from "@/components/common/Link";
import { useState, type CSSProperties } from "react";
import { Dialog } from "@/components/common/Dialog";
import { Icon } from "@/components/icons/Icon";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { charName, inkOn, pairDays, sinceLong, type CharKey, type PairData } from "@/lib/data/pair";
import { bubOf, CHAT_ROOM, FRAME_DEFAULTS2, FRAME_RATIO2, readChat, type ChatFrame, type ChatMsg } from "@/lib/data/pairFrames2";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { CHAT, FRAME_PIC, FRAME_TOP, RPG, STREAM } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import type { PickRequest } from "../../edit/PairTab";
import { FrameMenu } from "../FrameMenu";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import type { FrameCtx } from "../types";
import { useFrameEdit } from "../useFrameEdit";
import { ChatInfo } from "./ChatInfo";
import fs from "../frame.module.css";
import styles from "./chat.module.css";

export const chatOf = (p: PairData): ChatFrame => p.by_frame.chat ?? FRAME_DEFAULTS2.chat(p.chars[0]?.key ?? "A");

/** 대화방 배경 사진 넣기(편집 줄 [배경] · 편집 설정 창 — PairPlace가 불러요) */
export function chatBgRequest(p: PairData, setPair: (fn: (p: PairData) => PairData) => void): PickRequest {
  const bg = chatOf(p).bg;
  return {
    title: CHAT.bgSet,
    slots: [
      { key: "pc", label: PAIRTAB.pcSlot, ratio: FRAME_RATIO2.chatBgPc },
      { key: "mob", label: PAIRTAB.mobSlot, ratio: FRAME_RATIO2.chatBgMob },
    ],
    value: bg.img ? { img: bg.img.img, crops: bg.img.crops } : null,
    onPick: (v) => setPair((x) => ({ ...x, by_frame: { ...x.by_frame, chat: { ...chatOf(x), bg: { ...chatOf(x).bg, mode: "photo", img: { img: v.img, crops: v.crops } } } } })),
  };
}

export function Chat({ ctx }: { ctx: FrameCtx }) {
  const { pair: p, editing, narrow, tools, title, setRoot } = ctx;
  const fx = useFrameEdit(ctx);
  const cf = chatOf(p);
  const [run, setRun] = useState(0);
  const [menuAt, setMenuAt] = useState<HTMLElement | null>(null);
  const [info, setInfo] = useState(false);
  const all = pairImages(p);
  const viewAt = (label: string) => ctx.view(all, Math.max(0, all.findIndex((x) => x.label === label)));
  const set = (fn: (c: ChatFrame) => ChatFrame) =>
    ctx.setPair((x) => ({ ...x, by_frame: { ...x.by_frame, chat: readChat(fn(chatOf(x)), x.chars.map((c) => c.key)) } }));
  const putMsg = (i: number, patch: Partial<ChatMsg>) => set((c) => ({ ...c, msgs: c.msgs.map((m, j) => (j === i ? { ...m, ...patch } : m)) }));
  const move = (i: number, d: -1 | 1) =>
    set((c) => {
      const j = i + d;
      if (j < 0 || j >= c.msgs.length) return c;
      const a = c.msgs.slice();
      [a[i], a[j]] = [a[j]!, a[i]!];
      return { ...c, msgs: a };
    });
  const keys = fx.keys;
  const days = pairDays(p, ctx.post.created_at);

  function pickMsgPic(i: number | null, who: CharKey = keys[0]!) {
    const cur = i === null ? null : cf.msgs[i]!.pic;
    ctx.pick({
      title: i === null ? CHAT.addPic.replace("+ ", "") : FRAME_PIC.msgPic(i + 1),
      slots: [{ key: "one", label: "1:1", ratio: FRAME_RATIO2.pic }],
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) =>
        set((c) =>
          i === null
            ? { ...c, msgs: [...c.msgs, { who, t: "", at: "", pic: { img: v.img, crops: v.crops } }].slice(0, PAIR_FRAME_LIMITS.msgs) }
            : { ...c, msgs: c.msgs.map((m, j) => (j === i ? { ...m, pic: { img: v.img, crops: v.crops } } : m)) },
        ),
    });
  }
  function pickPic(i: number | null) {
    const cur = i === null ? null : cf.pics[i]!;
    ctx.pick({
      title: i === null ? FRAME_PIC.pic(cf.pics.length + 1) : FRAME_PIC.pic(i + 1),
      slots: [{ key: "one", label: "1:1", ratio: FRAME_RATIO2.pic }],
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) =>
        set((c) => ({
          ...c,
          pics: i === null ? [...c.pics, { img: v.img, crops: v.crops, video: false }].slice(0, PAIR_FRAME_LIMITS.pics) : c.pics.map((m, j) => (j === i ? { img: v.img, crops: v.crops, video: false } : m)),
        })),
    });
  }
  const pickPage = () =>
    ctx.pick({
      title: CHAT.pageSet,
      slots: [{ key: "pc", label: "16:9", ratio: FRAME_RATIO2.chatPage }],
      value: cf.page.img ? { img: cf.page.img.img, crops: cf.page.img.crops } : null,
      onPick: (v) => set((c) => ({ ...c, page: { ...c.page, mode: "photo", img: { img: v.img, crops: v.crops } } })),
    });

  const roomBg = cf.bg.mode === "color" ? cf.bg.color || CHAT_ROOM.color : CHAT_ROOM.photoBase;
  const msgs = editing ? cf.msgs : cf.msgs.filter((m) => m.pic || m.t.trim());
  const typer = cf.typing ? p.chars.find((c) => c.key === cf.typing) : undefined;
  const heads = p.chars.slice(0, 3);
  const infoPanel = <ChatInfo ctx={ctx} fx={fx} cf={cf} set={set} pickPic={pickPic} pickPage={pickPage} />;
  const pageColor = cf.page.mode === "color" ? cf.page.color || CHAT_ROOM.page : CHAT_ROOM.page;

  const room = (
    <section className={styles.room} aria-label={CHAT.chat} style={{ background: roomBg }} data-testid="frame-chat-room">
      {cf.bg.mode === "photo" && (cf.bg.img || editing) && (
        <FramePic
          img={cf.bg.img?.img}
          ratio={narrow ? FRAME_RATIO2.chatBgMob : FRAME_RATIO2.chatBgPc}
          crop={narrow ? cf.bg.img?.crops.mob : cf.bg.img?.crops.pc}
          fill
          label={FRAME_PIC.roomBg}
          editing={false}
          emptyText={editing ? CHAT.bgEmpty : undefined}
          className={styles.roomBg}
        />
      )}
      <header className={styles.head} data-noshot="">
        <Link href={ROUTES.board(ctx.board.id)} className={styles.ib} aria-label={FRAME_TOP.backAria}>
          ←
        </Link>
        {!narrow && (
          <span className={styles.heads} aria-hidden="true">
            {heads.map((c, i) => (
              <FramePic key={c.key} img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={false} className={styles.headAv} style={{ marginLeft: i ? -12 : 0 }} />
            ))}
            {p.chars.length > 3 && <span className={[styles.headAv, styles.headMore].join(" ")}>{CHAT.headMore(p.chars.length - 3)}</span>}
          </span>
        )}
        <div className={styles.headText}>
          <strong>
            {editing ? <Field value={title} onCommit={(v) => ctx.commit({ title: v })} label={PAIRTAB.name} editing size={8} /> : title} <span className={styles.dimInline}>{p.chars.length}</span>
          </strong>
          <span className={styles.dimSmall}>{CHAT.together(days)}</span>
        </div>
        <span className={styles.headTools}>
          {ctx.ctl}
          {!editing && !narrow && (
            <>
              <button type="button" className={styles.tb2} onClick={() => setRun((n) => n + 1)}>
                {RPG.replay}
              </button>
              <button type="button" className={styles.tb2} onClick={tools.toggleMotion}>
                {tools.motionOff ? FRAME_TOP.motionOn : FRAME_TOP.motionOff}
              </button>
              <button type="button" className={styles.tb2} aria-label={FRAME_TOP.menu} onClick={(e) => setMenuAt(e.currentTarget)}>
                ⋯
              </button>
              <Link href={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`} className={styles.tb2}>
                {RPG.asData}
              </Link>
            </>
          )}
          {!editing && narrow && (
            <button type="button" className={styles.ib} aria-label={RPG.motionMenu} aria-expanded={!!menuAt} onClick={(e) => setMenuAt(e.currentTarget)}>
              <Icon name="replay" size={18} />
            </button>
          )}
          {narrow && (
            <button type="button" className={styles.ib} aria-label={CHAT.infoOpen} onClick={() => setInfo(true)}>
              <Icon name="info" size={20} />
            </button>
          )}
        </span>
      </header>

      <div className={styles.msgs} key={run} data-testid="frame-chat-msgs">
        <div className={styles.date}>
          {editing ? (
            <>
              {STREAM.since} <Field value={p.since} onCommit={(v) => fx.patch({ since: v.trim() })} label={STREAM.since} placeholder={PAIRTAB.sincePh} editing size={10} maxLength={PAIR_LIMITS.since} />
            </>
          ) : (
            CHAT.firstMet(sinceLong(p, ctx.post.created_at))
          )}
        </div>
        {(editing || cf.notice.trim()) && (
          <div className={styles.notice}>
            <Icon name="pin" size={14} />
            <Field value={cf.notice} onCommit={(v) => set((c) => ({ ...c, notice: v }))} label={CHAT.noticeAria} placeholder={narrow ? CHAT.noticePhM : CHAT.noticePh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
          </div>
        )}
        {msgs.map((m, idx) => {
          const i = cf.msgs.indexOf(m);
          const who = fx.byKey(m.who);
          const first = idx === 0 || msgs[idx - 1]!.who !== m.who;
          const right = keys.indexOf(m.who) % 2 === 1;
          const bub = bubOf(cf, m.who);
          return (
            <div key={i} className={[styles.msg, right ? styles.r : "", styles.ani].join(" ")} style={{ ["--d" as string]: `${0.5 + idx * 0.6}s` }} data-testid="frame-chat-msg">
              <FramePic img={who.bust?.img} ratio={1} crop={who.bust?.crop} label={FRAME_PIC.bust(charName(who))} editing={false} className={styles.av} style={{ visibility: first ? "visible" : "hidden" }} />
              <div className={styles.msgCol}>
                {first && <span className={styles.msgName}>{who.name.trim() || `[캐릭터 ${who.key}]`}</span>}
                <div className={styles.msgLine}>
                  {m.pic ? (
                    <FramePic img={m.pic.img} ratio={1} crop={m.pic.crops.one} label={FRAME_PIC.msgPic(i + 1)} editing={editing} onEdit={() => pickMsgPic(i)} onView={() => viewAt(FRAME_PIC.msgPic(i + 1))} className={styles.msgPic} />
                  ) : (
                    <span className={styles.bub} style={{ background: bub, color: inkOn(bub) }}>
                      <Field value={m.t} onCommit={(v) => putMsg(i, { t: v })} label={CHAT.msgAria} placeholder={CHAT.msgPh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
                    </span>
                  )}
                  {(editing || m.at.trim()) && (
                    <span className={styles.tm}>
                      <Field value={m.at} onCommit={(v) => putMsg(i, { at: v })} label={CHAT.timeAria} placeholder={CHAT.timePh} editing={editing} size={6} maxLength={PAIR_LIMITS.since} />
                    </span>
                  )}
                </div>
                {editing && (
                  <span className={styles.mops}>
                    <button type="button" className={fs.erm} aria-label={CHAT.up} onClick={() => move(i, -1)}>
                      <Icon name="arrowUp" size={12} />
                    </button>
                    <button type="button" className={fs.erm} aria-label={CHAT.down} onClick={() => move(i, 1)}>
                      <Icon name="arrowDown" size={12} />
                    </button>
                    <button type="button" className={fs.erm} aria-label={CHAT.msgRemove} onClick={() => set((c) => ({ ...c, msgs: c.msgs.filter((_, j) => j !== i) }))}>
                      <Icon name="close" size={12} />
                    </button>
                  </span>
                )}
              </div>
            </div>
          );
        })}
        {editing && cf.msgs.length < PAIR_FRAME_LIMITS.msgs && (
          <span className={styles.adders}>
            {keys.map((k) => (
              <button key={k} type="button" className={fs.eadd} onClick={() => set((c) => ({ ...c, msgs: [...c.msgs, { who: k, t: "", at: "", pic: null }] }))}>
                {CHAT.addMsg(k)}
              </button>
            ))}
            <button type="button" className={fs.eadd} onClick={() => pickMsgPic(null)}>
              {CHAT.addPic}
            </button>
          </span>
        )}
        {typer && (
          <div className={[styles.msg, styles.ani].join(" ")} style={{ ["--d" as string]: `${0.7 + msgs.length * 0.6}s` }} data-testid="frame-chat-typing">
            <FramePic img={typer.bust?.img} ratio={1} crop={typer.bust?.crop} label={FRAME_PIC.bust(charName(typer))} editing={false} className={styles.avSm} />
            <div className={styles.msgCol}>
              <span className={styles.msgName}>{CHAT.typing(typer.name.trim() || `[캐릭터 ${typer.key}]`)}</span>
              <span className={styles.typing} aria-label={CHAT.typingAria}>
                <i />
                <i />
                <i />
              </span>
            </div>
          </div>
        )}
        {editing && (
          <span className={styles.adders}>
            {typer ? (
              <>
                <button type="button" className={styles.swap} aria-label={CHAT.typingWho} onClick={() => set((c) => ({ ...c, typing: fx.nextKey(typer.key) }))}>
                  {CHAT.typing(typer.key)} ⇄
                </button>
                <button type="button" className={styles.swap} onClick={() => set((c) => ({ ...c, typing: null }))}>
                  {CHAT.typingOff}
                </button>
              </>
            ) : (
              <button type="button" className={fs.eadd} onClick={() => set((c) => ({ ...c, typing: keys[0]! }))}>
                {CHAT.typingOn}
              </button>
            )}
          </span>
        )}
      </div>

      <div className={styles.input} data-noshot="">
        <span>{narrow ? CHAT.readonlyM : CHAT.readonly(p.chars.length)}</span>
      </div>
    </section>
  );

  return (
    <div
      ref={setRoot}
      className={[fs.root, styles.root].join(" ")}
      data-motion={tools.motionOff ? "off" : "on"}
      data-editing={editing ? "1" : "0"}
      style={{ ["--fn" as string]: ctx.font.name, fontFamily: ctx.font.body, background: narrow ? undefined : pageColor } as CSSProperties}
      data-testid="frame-chat"
    >
      {!narrow && cf.page.mode === "photo" && cf.page.img && (
        <FramePic img={cf.page.img.img} ratio={FRAME_RATIO2.chatPage} crop={cf.page.img.crops.pc} fill label={FRAME_PIC.pageBg} editing={false} className={styles.pageBg} testId="frame-chat-page-bg" />
      )}
      {narrow ? (
        room
      ) : (
        <div className={styles.box}>
          {room}
          <aside className={styles.aside} aria-label={CHAT.info}>
            {infoPanel}
          </aside>
        </div>
      )}

      {narrow && (
        <Dialog open={info} onClose={() => setInfo(false)} title={CHAT.info} testId="frame-chat-panel">
          {infoPanel}
        </Dialog>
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
