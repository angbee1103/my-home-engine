"use client";

/**
 * 서식 글 보여 주기 — 저장한 blocks를 그대로 그려요(글 보기 · 미리보기 · 프로필 소개).
 *
 * - 글자는 **글자로만** 그려요(HTML로 끼워 넣지 않음). `<script>`가 적혀 있어도 그 글자가 보일 뿐이에요(D5 9장).
 * - 그리기 전에 늘 normalizeBlocks를 지나요(정해진 서식 · 안전한 링크만).
 * - 사진은 볼 때마다 문이 권한을 보고 주소를 줘요. 못 보는 사람에게는 빈칸이에요.
 * - 포스팅 본문의 사진(한 장 · 나란히 · 묶음)을 누르면 원본을 크게 보는 창이 떠요(2026-12-16). 그 글의 사진끼리 넘겨 보고,
 *   접은 글의 사진은 그 접은 글 안에서만 넘겨요(아직 안 펼친 사진이 먼저 보이지 않게).
 * - 유튜브는 누르기 전까지 불러오지 않아요(누른 뒤에만 유튜브에 연결 · 쿠키를 덜 남기는 주소).
 * - 사진 묶음은 한 칸 안에서 ‹ ›로 넘겨 보거나(PhotoSlider) 여백 없이 세로로 이어 보고(PhotoStrip · 웹툰), 접은 글은 제목을 누르면 펼쳐져요(포스팅 본문만 — 2026-12-16).
 *   접혀 있는 동안은 안의 사진 · 영상을 불러오지 않아요(펼칠 때 처음 불러와요).
 * - 올린 영상 파일(포스팅 본문만 — `video`)은 controls만 · 저절로 틀지 않아요. 주소는 사진처럼 문이 권한을 보고 줘요.
 */

import Link from "@/components/common/Link";
import { useId, useState, type CSSProperties, type ReactNode } from "react";
import { Icon } from "@/components/icons/Icon";
import type { BaseFont } from "@/lib/config/keys";
import { normalizeBlocks, photosOf, safeHref, type Blocks, type FlatBlock, type FoldBlock, type RichMode, type Segment } from "@/lib/richtext/blocks";
import type { ImageRef } from "@/lib/media/refs";
import { FOLD, PHOTO_VIEW, VIDEO } from "@/lib/text/media";
import { VideoPlayer } from "../media/video";
import { youtubeEmbed, youtubeWatch } from "@/lib/media/youtube";
import { OriginalViewer } from "../media/OriginalViewer";
import { PhotoLine } from "../media/PhotoLine";
import { PhotoSlider } from "../media/PhotoSlider";
import { PhotoStrip } from "../media/PhotoStrip";
import styles from "./editor.module.css";

type Props = {
  value: Blocks | null | undefined;
  mode?: RichMode;
  font?: BaseFont | null;
  baseLineHeight?: number;
  /** 올린 영상 파일 · 사진 묶음 · 접은 글을 보여 줄지(포스팅 본문만 — 확정 2026-12-03 · 2026-12-16) */
  video?: boolean;
  /** 글 속의 https 주소를 저절로 링크로(메모 낱장 — 시안 4-1 "링크는 자동으로 걸려요" · F9). 새 창 · 안전 설정 */
  autoLink?: boolean;
  className?: string;
  testId?: string;
};

/** https 주소 찾기(띄어쓰기 · 괄호 · 따옴표 앞에서 끝남 · 끝의 문장 부호는 빼요) */
const URL_IN_TEXT = /https:\/\/[^\s<>"'()]+/g;

function linkify(text: string): ReactNode {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_IN_TEXT)) {
    let url = m[0];
    const tail = /[.,!?:;~]+$/.exec(url)?.[0] ?? "";
    if (tail) url = url.slice(0, -tail.length);
    const safe = safeHref(url);
    const at = m.index ?? 0;
    if (!safe || !safe.startsWith("https://")) continue;
    out.push(text.slice(last, at));
    out.push(
      <a key={at} href={safe} target="_blank" rel="noopener noreferrer nofollow">
        {url}
      </a>,
    );
    last = at + url.length;
  }
  out.push(text.slice(last));
  return out;
}

function lines(text: string, autoLink = false): ReactNode {
  const parts = text.split("\n");
  return parts.map((p, i) => (
    <span key={i}>
      {i > 0 && <br />}
      {autoLink ? linkify(p) : p}
    </span>
  ));
}

function SegmentView({ s, autoLink = false }: { s: Segment; autoLink?: boolean }) {
  let node: ReactNode = lines(s.text, autoLink && !s.href);
  const style: CSSProperties = {};
  if (s.color) style.color = typeof s.color === "string" ? s.color : `var(--c-${s.color.theme})`;
  if (s.size) {
    style.fontSize = `${s.size}px`;
    style.lineHeight = 1.35;
  }
  if (Object.keys(style).length) node = <span style={style}>{node}</span>;
  if (s.hl) node = <mark style={{ background: s.hl, color: "#111" }}>{node}</mark>;
  if (s.s) node = <s>{node}</s>;
  if (s.u) node = <u>{node}</u>;
  if (s.i) node = <em>{node}</em>;
  if (s.b) node = <strong>{node}</strong>;
  if (s.href) {
    const outside = s.href.startsWith("https://");
    // 홈 안의 주소는 화면을 통째로 새로 열지 않고 옮겨요(브금이 안 끊기게 — D4 11장 15번 · F5)
    node = outside ? (
      <a href={s.href} target="_blank" rel="noopener noreferrer nofollow">
        {node}
      </a>
    ) : (
      <Link href={s.href}>{node}</Link>
    );
  }
  return <>{node}</>;
}

/** 본문 유튜브 — 시안 2-3의 16:9 영상 칸. 누르기 전에는 유튜브에 아무것도 안 보내고, [여기서 재생]을 누르면 그 자리에 영상이 떠요 */
function YoutubeEmbed({ id }: { id: string }) {
  const [on, setOn] = useState(false);
  if (on) {
    return (
      <span className={styles.ytFrame}>
        <iframe src={`${youtubeEmbed(id)}?autoplay=1`} title="유튜브 영상" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      </span>
    );
  }
  return (
    <span className={[styles.ytFrame, styles.ytWait].join(" ")}>
      <button type="button" className={styles.ytPlay} onClick={() => setOn(true)}>
        <Icon name="play" size={22} />
        여기서 재생
      </button>
      <a className={styles.ytOut} href={youtubeWatch(id)} target="_blank" rel="noopener noreferrer">
        유튜브에서 보기
      </a>
    </span>
  );
}

type LineProps = { x: FlatBlock; autoLink: boolean; /** 이 줄의 첫 사진이 몇 번째인지 */ first?: number; onOpen?: (no: number) => void };

function Line({ x, autoLink, first = 0, onOpen }: LineProps) {
  if (x.t === "hr") return <hr />;
  if (x.t === "img" || x.t === "row")
    return (
      <figure className={styles.viewImg}>
        <PhotoLine imgs={photosOf(x)} w={x.w} first={first} onOpen={onOpen} />
      </figure>
    );
  if (x.t === "gal" && x.look === "strip")
    return (
      <figure className={styles.viewYt}>
        <PhotoStrip imgs={x.imgs} first={first} onOpen={onOpen} />
      </figure>
    );
  if (x.t === "gal")
    return (
      <figure className={styles.viewYt}>
        <PhotoSlider imgs={x.imgs} onOpen={onOpen && ((i) => onOpen(first + i))} />
      </figure>
    );
  if (x.t === "yt")
    return (
      <figure className={styles.viewYt}>
        <YoutubeEmbed id={x.id} />
      </figure>
    );
  if (x.t === "video")
    return (
      <figure className={styles.viewYt} data-testid="rich-video">
        <VideoPlayer file={{ file: x.file }} label={VIDEO.player} />
      </figure>
    );
  const style: CSSProperties = {};
  if (x.align) style.textAlign = x.align;
  if (x.align === "justify") style.textAlignLast = "left"; // 양쪽 정렬은 마지막 줄만 왼쪽
  if (x.lh) style.lineHeight = x.lh;
  if (x.ls) style.letterSpacing = `${x.ls}em`;
  return <p style={style}>{x.c.length ? x.c.map((s, j) => <SegmentView key={j} s={s} autoLink={autoLink} />) : <br />}</p>;
}

/** 줄들을 차례로 — 줄마다 첫 사진의 번호를 세어 줘요 */
function linesWith<T extends FlatBlock | FoldBlock>(list: readonly T[]): { x: T; first: number }[] {
  let n = 0;
  return list.map((x) => {
    const first = n;
    if (x.t !== "fold") n += photosOf(x).length;
    return { x, first };
  });
}
const photosAmong = (list: readonly (FlatBlock | FoldBlock)[]): ImageRef[] => list.flatMap((x) => (x.t === "fold" ? [] : photosOf(x)));

/** 접은 글 — 제목을 누르면 펼치고 다시 누르면 접어요. 처음 펼칠 때 안을 그려요(한 번 그린 뒤에는 숨기기만 — 보던 영상이 처음으로 안 돌아가게) */
function Fold({ x, autoLink, onZoom }: { x: FoldBlock; autoLink: boolean; onZoom?: (imgs: ImageRef[], no: number) => void }) {
  const [open, setOpen] = useState(x.open === true);
  const [drawn, setDrawn] = useState(open);
  const id = useId();
  return (
    <div className={styles.fold} data-open={open ? "1" : "0"} data-testid="rich-fold">
      <button
        type="button"
        className={styles.foldBtn}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          setOpen(!open);
          setDrawn(true);
        }}
      >
        <Icon name="chevronRight" size={18} />
        <span>{x.title || FOLD.title0}</span>
      </button>
      <div id={id} className={styles.foldBody} hidden={!open}>
        {drawn && linesWith(x.blocks).map((b, i) => <Line key={i} x={b.x} autoLink={autoLink} first={b.first} onOpen={onZoom && ((no) => onZoom(photosAmong(x.blocks), no))} />)}
      </div>
    </div>
  );
}

export function RichView({ value, mode = "full", font = null, baseLineHeight = 1.9, video = false, autoLink = false, className, testId }: Props) {
  const b = normalizeBlocks(value ?? { v: 1, blocks: [] }, mode, { video });
  // 창은 처음 누를 때 만들고, 닫은 뒤에는 남겨 둬요(초점이 누른 사진으로 돌아가게)
  const [zoom, setZoom] = useState<{ open: boolean; imgs: ImageRef[]; no: number } | null>(null);
  const onZoom = video ? (imgs: ImageRef[], no: number) => setZoom({ open: true, imgs, no }) : undefined;
  const list = b?.blocks ?? [];
  return (
    <>
      <div className={[styles.view, className].filter(Boolean).join(" ")} data-font={font ?? "body"} style={{ ["--rich-lh" as string]: String(baseLineHeight) }} data-testid={testId}>
        {linesWith(list).map(({ x, first }, i) =>
          x.t === "fold" ? <Fold key={i} x={x} autoLink={autoLink} onZoom={onZoom} /> : <Line key={i} x={x} autoLink={autoLink} first={first} onOpen={onZoom && ((no) => onZoom(photosAmong(list), no))} />,
        )}
      </div>
      {onZoom && zoom && <OriginalViewer open={zoom.open} onClose={() => setZoom({ ...zoom, open: false })} images={zoom.imgs.map((img, i) => ({ img, label: PHOTO_VIEW.label(i + 1) }))} start={zoom.no} big />}
    </>
  );
}
