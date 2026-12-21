/**
 * 이 페어에 넣은 그림 목록(원본 보기 · 원본 한 번에 받기가 같이 씀 — 시안 5-3의 VIEWS 차례: 메인 → 캐릭터마다 전신 · 흉상 → SD · 추가 그림).
 * 그 뒤에 두상 · 틀에만 있는 칸의 그림(풀스크린 배경 · 스트리밍 회차 · 스토어 대표 그림 · 미디어 · RPG SD 토큰 ·
 * RPG 그림 탭 · 메신저 대표 그림 · 사진 칸 · 대화 사진 · 배경 · 바깥 배경)을 이어요. 빈칸은 빼요.
 * 메신저 사진 · 동영상 칸의 영상은 그림 보기에 넣지 않아요(pairFiles가 원본 한 번에 받기에만 더해요).
 */

import { charName, type PairData } from "@/lib/data/pair";
import { FRAME_PIC } from "@/lib/text/pairFrames";
import type { ViewImg } from "./types";

export function pairImages(p: PairData): ViewImg[] {
  const out: ViewImg[] = [];
  if (p.main) out.push({ img: p.main.img, label: FRAME_PIC.main });
  for (const c of p.chars) {
    if (c.full)
      out.push({ img: c.full.img, label: FRAME_PIC.full(charName(c)) });
    if (c.bust)
      out.push({ img: c.bust.img, label: FRAME_PIC.bust(charName(c)) });
  }
  p.extras.forEach((x, i) =>
    out.push({ img: x.img, label: FRAME_PIC.extra(x.label, i) }),
  );
  for (const c of p.chars)
    if (c.head)
      out.push({ img: c.head.img, label: FRAME_PIC.head(charName(c)) });
  if (p.by_frame.poster?.bg)
    out.push({ img: p.by_frame.poster.bg.img, label: FRAME_PIC.bg });
  (p.by_frame.stream?.eps ?? []).forEach((e, i) => {
    if (e.img)
      out.push({ img: e.img.img, label: e.t.trim() || FRAME_PIC.ep(i + 1) });
  });
  const st = p.by_frame.store;
  if (st?.cap) out.push({ img: st.cap.img, label: FRAME_PIC.cap });
  (st?.media ?? []).forEach((m, i) =>
    out.push({ img: m.img, label: FRAME_PIC.media(i + 1) }),
  );
  if (p.by_frame.rpg?.sd) out.push({ img: p.by_frame.rpg.sd.img, label: FRAME_PIC.sd });
  (p.by_frame.rpg?.arts ?? []).forEach((a, i) =>
    out.push({ img: a.img, label: FRAME_PIC.art(i + 1) }),
  );
  const ch = p.by_frame.chat;
  if (ch?.icon) out.push({ img: ch.icon.img, label: FRAME_PIC.icon });
  (ch?.pics ?? []).forEach((m, i) => {
    if (!m.video) out.push({ img: m.img, label: FRAME_PIC.pic(i + 1) });
  });
  (ch?.msgs ?? []).forEach((m, i) => {
    if (m.pic) out.push({ img: m.pic.img, label: FRAME_PIC.msgPic(i + 1) });
  });
  if (ch?.bg.img) out.push({ img: ch.bg.img.img, label: FRAME_PIC.roomBg });
  if (ch?.page.img) out.push({ img: ch.page.img.img, label: FRAME_PIC.pageBg });
  return out;
}

/** 원본 한 번에 받기에 넣을 것 = 그림 전부 + 메신저 사진 · 동영상 칸의 영상 */
export function pairFiles(p: PairData): ViewImg[] {
  const videos = (p.by_frame.chat?.pics ?? []).flatMap((m, i) => (m.video ? [{ img: m.img, label: FRAME_PIC.video(i + 1) }] : []));
  return [...pairImages(p), ...videos];
}

/** 목록에서 이 그림의 자리(없으면 0) */
export const indexOfImg = (list: ViewImg[], label: string) =>
  Math.max(
    0,
    list.findIndex((x) => x.label === label),
  );
