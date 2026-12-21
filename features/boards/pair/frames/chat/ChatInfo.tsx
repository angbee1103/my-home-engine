"use client";

/**
 * 메신저 대화형의 대화방 정보(시안 5-13 오른쪽 칸 · 5-14 ⓘ로 여는 화면).
 * 대표 그림 · 페어 이름 · #태그 · 커뮤 이름 / 대화 상대(흉상 · 이름 · 키 · 성별 · 한 줄 설명(PC) — 누르면 아래 자세히 칸) /
 * 자세히 칸(전신 · 특징 · 참고 — 같이 쓰는 캐릭터 칸) / 사진 · 동영상(이 틀에 넣은 사진 · 영상만 — 고침 2026-12-03) /
 * 꾸미기(편집 중에만 — 대화방 배경 사진 / 단색 · 배경 색 · 바깥 배경 사진 / 단색(PC) · 캐릭터마다 말풍선 색) / 관계.
 */

import Link from "@/components/common/Link";
import { useState } from "react";
import { Icon } from "@/components/icons/Icon";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { charName, PAIR_RATIO, type CharKey, type PairChar } from "@/lib/data/pair";
import { bubOf, CHAT_ROOM, FRAME_RATIO2, type ChatFrame } from "@/lib/data/pairFrames2";
import { isHex } from "@/lib/richtext/blocks";
import { ROUTES } from "@/lib/routes";
import { PAIRTAB } from "@/lib/text/pair";
import { CHAT, FRAME_PIC, FRAME_TOP, FULL } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { pairImages } from "../images";
import { FeatRows, Relations, RemoveChar } from "../shared";
import { VideoAdd, VideoDialog, VideoTile } from "./ChatVideo";
import type { FrameCtx } from "../types";
import type { FrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./chat.module.css";

const shown = (c: PairChar) => c.name.trim() || `[캐릭터 ${c.key}]`;

/** 색 고르기 + 색 코드(시안 5-13 꾸미기 · 0.4초 모아 저장은 하지 않고 고른 때 저장) */
function ColorRow({ label, value, onPick }: { label: string; value: string; onPick: (hex: string) => void }) {
  const [hex, setHex] = useState(value);
  const [was, setWas] = useState(value);
  if (value !== was) {
    setWas(value);
    setHex(value);
  }
  return (
    <div className={styles.cpr}>
      <span className={styles.cpl}>{label}</span>
      <label className={styles.cpk} style={{ background: value }}>
        <input type="color" value={value} onChange={(e) => onPick(e.target.value.toLowerCase())} aria-label={CHAT.colorPick(label)} />
      </label>
      <input
        className={styles.hex}
        type="text"
        maxLength={7}
        value={hex}
        aria-label={CHAT.hexAria(label)}
        onChange={(e) => setHex(e.target.value)}
        onBlur={() => {
          const v = hex.trim().startsWith("#") ? hex.trim() : `#${hex.trim()}`;
          if (isHex(v)) onPick(v.toLowerCase());
          else setHex(value);
        }}
      />
    </div>
  );
}

export function ChatInfo({
  ctx,
  fx,
  cf,
  set,
  pickPic,
  pickPage,
}: {
  ctx: FrameCtx;
  fx: FrameEdit;
  cf: ChatFrame;
  set: (fn: (c: ChatFrame) => ChatFrame) => void;
  pickPic: (i: number | null) => void;
  pickPage: () => void;
}) {
  const { pair: p, editing, narrow, title, tags } = ctx;
  const [see, setSee] = useState<CharKey>(p.chars[0]!.key);
  const [playing, setPlaying] = useState<number | null>(null);
  const cur = p.chars.find((c) => c.key === see) ?? p.chars[0]!;
  const imgs = pairImages(p);
  const viewAt = (label: string) => ctx.view(imgs, Math.max(0, imgs.findIndex((x) => x.label === label)));
  const comm = p.card.texts.comm?.trim() ?? "";
  const sub = [...tags.map((t) => `#${t}`), ...(comm ? [comm] : [])].join(" · ");
  const setChar = (k: CharKey, patch: { bub?: string; desc?: string }) =>
    set((c) => ({ ...c, chars: { ...c.chars, [k]: { bub: c.chars[k]?.bub ?? "", desc: c.chars[k]?.desc ?? "", ...patch } } }));
  const pickIcon = () =>
    ctx.pick({
      title: FRAME_PIC.icon,
      slots: [{ key: "one", label: "1:1", ratio: FRAME_RATIO2.icon }],
      value: cf.icon ? { img: cf.icon.img, crops: cf.icon.crops } : null,
      onPick: (v) => set((c) => ({ ...c, icon: { img: v.img, crops: v.crops } })),
    });

  // 사진 · 동영상: 이 틀에 넣은 사진 · 영상만(고침 2026-12-03 — 전신 · 흉상 · 추가 그림과 잇지 않아요)
  const labelOf = (i: number) => (cf.pics[i]!.video ? FRAME_PIC.video(i + 1) : FRAME_PIC.pic(i + 1));
  const photoList = cf.pics.flatMap((m, i) => (m.video ? [] : [{ img: m.img, label: FRAME_PIC.pic(i + 1) }]));

  return (
    <div className={styles.info} data-testid="frame-chat-info">
      <div className={styles.infoHead}>
        {(editing || cf.icon || p.main) && (
          <FramePic
            img={cf.icon?.img ?? p.main?.img}
            ratio={1}
            crop={cf.icon?.crops.one}
            fill={!cf.icon}
            label={FRAME_PIC.icon}
            editing={editing}
            onEdit={pickIcon}
            onView={() => (cf.icon ? ctx.view([{ img: cf.icon.img, label: FRAME_PIC.icon }], 0) : viewAt(FRAME_PIC.main))}
            emptyText={CHAT.iconEmpty}
            className={styles.icon}
          />
        )}
        <strong className={styles.infoName}>{title}</strong>
        {sub && <span className={styles.dim}>{sub}</span>}
      </div>

      <div>
        <p className={styles.sec}>{CHAT.with(p.chars.length)}</p>
        {p.chars.map((c) => {
          const bub = bubOf(cf, c.key);
          const desc = cf.chars[c.key]?.desc ?? "";
          const line = [`${c.h}cm`, c.sex.trim(), narrow ? "" : desc.trim()].filter(Boolean).join(" · ");
          if (!editing)
            return (
              <button key={c.key} type="button" className={styles.mem} aria-pressed={c.key === cur.key} onClick={() => setSee(c.key)} data-testid="frame-chat-member">
                <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={false} className={styles.memAv} style={{ outlineColor: c.point }} />
                <span className={styles.memText}>
                  <strong>{shown(c)}</strong>
                  <span>{line}</span>
                </span>
              </button>
            );
          return (
            <div key={c.key} className={styles.memEdit} data-testid="frame-chat-member">
              <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing onEdit={() => fx.pickChar(c.key, "bust")} className={styles.memAv} style={{ outlineColor: c.point }} />
              <span className={styles.memText}>
                <Field value={c.name} onCommit={(v) => fx.setChar(c.key, { name: v })} label={`${PAIRTAB.charPh(c.key)} 이름`} placeholder={PAIRTAB.charPh(c.key)} editing size={8} maxLength={PAIR_LIMITS.field} />
                <span>
                  <Field value={c.h} onCommit={(v) => fx.setChar(c.key, { h: v.trim() })} label={FULL.heightAria} editing size={3} maxLength={PAIR_LIMITS.short} />
                  cm ·{" "}
                  <Field value={c.sex} onCommit={(v) => fx.setChar(c.key, { sex: v })} label={FULL.sex} placeholder={PAIRTAB.sex} editing size={4} maxLength={PAIR_LIMITS.field} />
                  {!narrow && (
                    <>
                      {" · "}
                      <Field value={desc} onCommit={(v) => setChar(c.key, { desc: v })} label={CHAT.descAria} placeholder={CHAT.descPh} editing size={10} maxLength={PAIR_LIMITS.field} />
                    </>
                  )}
                </span>
              </span>
              <label className={styles.bubPick} style={{ background: bub }} title={CHAT.bub(c.key)}>
                <input type="color" value={bub} onChange={(e) => setChar(c.key, { bub: e.target.value.toLowerCase() })} aria-label={CHAT.bubPick(c.key)} />
              </label>
              <RemoveChar c={c} fx={fx} editing className={styles.memRm} />
            </div>
          );
        })}
        {editing && fx.canAdd && (
          <button type="button" className={fs.eadd} style={{ width: "100%", marginTop: 6 }} onClick={fx.addChar}>
            {FULL.addChar}
          </button>
        )}
      </div>

      {editing && (
        <div className={styles.seeRow}>
          <span className={styles.dim}>{CHAT.seeChar}</span>
          {p.chars.map((c) => (
            <button key={c.key} type="button" className={styles.seg} aria-pressed={c.key === cur.key} aria-label={CHAT.seeCharAria(c.key)} onClick={() => setSee(c.key)}>
              {c.key}
            </button>
          ))}
        </div>
      )}

      {(editing || cur.full || cur.feats.some((f) => f.trim()) || cur.note.trim()) && (
        <div className={styles.detail} data-testid="frame-chat-detail">
          {(editing || cur.full) && (
            <FramePic img={cur.full?.img} ratio={PAIR_RATIO.full} crop={cur.full?.crop} label={FRAME_PIC.full(charName(cur))} editing={editing} onEdit={() => fx.pickChar(cur.key, "full")} onView={() => viewAt(FRAME_PIC.full(charName(cur)))} emptyText={`[${cur.key} 전신]`} className={styles.detailFull} />
          )}
          <table className={styles.tb}>
            <tbody>
              {(editing || cur.feats.some((f) => f.trim())) && (
                <tr>
                  <th>{CHAT.feats}</th>
                  <td style={{ lineHeight: 1.6 }}>
                    <FeatRows c={cur} editing={editing} fx={fx} />
                  </td>
                </tr>
              )}
              {(editing || cur.note.trim()) && (
                <tr>
                  <th>{CHAT.note}</th>
                  <td>
                    <Field value={cur.note} onCommit={(v) => fx.setChar(cur.key, { note: v })} label={FULL.note} placeholder={CHAT.notePh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {(editing || cf.pics.length > 0) && (
        <div>
          <p className={styles.sec}>{CHAT.pics}</p>
          <div className={styles.pics} data-testid="frame-chat-pics">
            {cf.pics.map((m, i) => (
              <span key={i} className={styles.picWrap}>
                {m.video ? (
                  <VideoTile img={m.img} label={labelOf(i)} onOpen={() => setPlaying(i)} />
                ) : (
                  <FramePic
                    img={m.img}
                    ratio={FRAME_RATIO2.pic}
                    crop={m.crops.one}
                    fill
                    label={labelOf(i)}
                    editing={editing}
                    onEdit={() => pickPic(i)}
                    onView={() => ctx.view(photoList, Math.max(0, photoList.findIndex((x) => x.label === labelOf(i))))}
                    className={styles.pic}
                  />
                )}
                {editing && (
                  <button type="button" className={[fs.erm, styles.picRm].join(" ")} aria-label={CHAT.picRemoveAt(labelOf(i))} onClick={() => set((c) => ({ ...c, pics: c.pics.filter((_, j) => j !== i) }))}>
                    <Icon name="minus" size={12} />
                  </button>
                )}
              </span>
            ))}
            {editing && cf.pics.length < PAIR_FRAME_LIMITS.pics && (
              <button type="button" className={[fs.eadd, styles.picAdd].join(" ")} onClick={() => pickPic(null)}>
                {CHAT.addPic}
              </button>
            )}
          </div>
          {editing && cf.pics.length < PAIR_FRAME_LIMITS.pics && (
            <div className={styles.videoRow}>
              <VideoAdd onAdd={(ref) => set((c) => ({ ...c, pics: [...c.pics, { img: ref, crops: {}, video: true }].slice(0, PAIR_FRAME_LIMITS.pics) }))} />
            </div>
          )}
          <VideoDialog img={playing !== null && cf.pics[playing]?.video ? cf.pics[playing]!.img : null} label={playing !== null && cf.pics[playing] ? labelOf(playing) : ""} onClose={() => setPlaying(null)} />
        </div>
      )}

      {editing && (
        <div data-testid="frame-chat-deco">
          <p className={styles.sec}>
            {CHAT.deco} <span style={{ fontSize: 11 }}>{CHAT.decoHint}</span>
          </p>
          <div className={styles.deco}>
            <div className={styles.cpr}>
              <span className={styles.cpl}>{CHAT.bg}</span>
              <div className={styles.segs}>
                {(["photo", "color"] as const).map((m) => (
                  <button key={m} type="button" className={styles.seg2} aria-pressed={cf.bg.mode === m} onClick={() => set((c) => ({ ...c, bg: { ...c.bg, mode: m } }))}>
                    {m === "photo" ? CHAT.bgPhoto : CHAT.bgColor}
                  </button>
                ))}
              </div>
            </div>
            {cf.bg.mode === "color" && <ColorRow label={CHAT.bgColorL} value={cf.bg.color || CHAT_ROOM.color} onPick={(hex) => set((c) => ({ ...c, bg: { ...c.bg, color: hex } }))} />}
            {/* 바깥 배경은 PC에만 보여요(폰은 대화방이 화면을 채움) */}
            {!narrow && (
              <>
                <div className={styles.cpr} data-testid="frame-chat-page">
                  <span className={styles.cpl} title={CHAT.pageHint}>
                    {CHAT.page}
                  </span>
                  <div className={styles.segs}>
                    {(["photo", "color"] as const).map((m) => (
                      <button key={m} type="button" className={styles.seg2} aria-pressed={cf.page.mode === m} aria-label={`${CHAT.page} ${m === "photo" ? CHAT.bgPhoto : CHAT.bgColor}`} onClick={() => set((c) => ({ ...c, page: { ...c.page, mode: m } }))}>
                        {m === "photo" ? CHAT.bgPhoto : CHAT.bgColor}
                      </button>
                    ))}
                  </div>
                </div>
                {cf.page.mode === "color" ? (
                  <ColorRow label={CHAT.pageColorL} value={cf.page.color || CHAT_ROOM.page} onPick={(hex) => set((c) => ({ ...c, page: { ...c.page, color: hex } }))} />
                ) : (
                  <button type="button" className={fs.eadd} onClick={pickPage}>
                    {cf.page.img ? CHAT.pageChange : CHAT.pagePick}
                  </button>
                )}
              </>
            )}
            {p.chars.map((c) => (
              <ColorRow key={c.key} label={CHAT.bub(c.key)} value={bubOf(cf, c.key)} onPick={(hex) => setChar(c.key, { bub: hex })} />
            ))}
          </div>
        </div>
      )}

      <div>
        <p className={styles.sec}>{CHAT.rel}</p>
        <div className={styles.rels}>
          <Relations p={p} editing={editing} fx={fx} memo={false} />
        </div>
      </div>

      {narrow && !editing && (
        <Link href={`${ROUTES.post(ctx.board.id, ctx.post.id)}?as=full`} className={styles.asDataM}>
          {FRAME_TOP.asData}
        </Link>
      )}
    </div>
  );
}
