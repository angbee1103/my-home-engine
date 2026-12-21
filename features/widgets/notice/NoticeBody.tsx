"use client";

/**
 * 흐르는 공지 위젯의 안(F18 ② · 시안 8-13 · 8-14 · D5 6장 notice).
 * 레이아웃 다섯:
 * - 글씨만(text) · 전광판(tick) · 마스킹 테이프(tape) = 바탕화면에 그대로 붙이는 공지(창 없음 · 끌어서 옮김 · 기울기 — 창 틀은 WidgetWindow)
 * - 상단 띠(bar) = 메뉴줄 바로 아래 홈 폭 가득(옮기지 않음 · 띠 바탕색 · 글자색은 바탕 밝기에 맞춰 저절로)
 * - 창(win) = 위젯 창 + 흐르는 글 + 공지 목록
 *
 * - 공지는 모든 레이아웃이 같은 목록(cfg.msgs)이고, 링크가 있으면 밑줄 · 누르면 그 글로(홈 안 = 같은 창 · 바깥 = 새 창).
 * - 흐르는 글은 두 벌을 이어 붙여 -50%까지 옮기는 CSS 움직임(시안 그대로) — 둘째 벌은 화면 읽기 · Tab에서 빠져요.
 *   한 벌이 칸 폭보다 짧으면 한 벌 안에 공지를 칸 폭만큼 되풀이해 넣어요(2026-12-08 — 위젯을 넓히면 글이 흐르다 중간에 끊겨
 *   빈칸이 보이고 처음으로 튀던 것). 되풀이한 만큼 한 바퀴 시간도 늘려서 글자가 지나가는 빠르기는 그대로예요.
 *   방향 왼쪽 / 오른쪽 / 멈춤 · 마우스를 올리면(또는 키보드 초점이 들어오면) 멈추기 / 계속.
 *   기기의 "동작 줄이기"면 흐르지 않아요(CSS) · 홈의 "모션 끄기"는 흐르는 글을 멈추지 않아요(브금 위젯의 판과 같음 — R4-55 ①).
 * - 모바일(쌓아서 그림)에서는 기울이지 않아요(가로 넘침이 생기지 않게).
 */

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { NOTICE_MARQUEE } from "@/lib/config/limits";
import { luminance } from "@/lib/shell/theme";
import { NOTICE_W } from "@/lib/text/widgetF18b";
import { noticeLook, noticeSeconds, readNotice, type NoticeCfg, type NoticeFont } from "@/lib/widgets/f18bCfg";
import { layoutLabel } from "@/lib/widgets/kinds";
import type { WidgetBodyProps } from "../registry";
import { WLink } from "../content/WLink";
import styles from "./notice.module.css";

const FONT: Record<NoticeFont, string> = { sans: "var(--font-sans)", serif: "var(--font-serif)", hand: "var(--font-hand)", dot: "var(--font-dot)" };

function Megaphone() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 6.5v3h2l5 3v-9l-5 3z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M11.5 5.5c1 .8 1 4.2 0 5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

/** 흐르는 글 한 줄(두 벌 — 둘째는 aria-hidden) */
function Marquee({ c, off, label }: { c: NoticeCfg; off: boolean; label: string }) {
  const box = useRef<HTMLDivElement | null>(null);
  const first = useRef<HTMLSpanElement | null>(null);
  // 한 벌 안에 공지 목록을 몇 번 넣나 — 한 벌이 칸 폭보다 길어야 이음매 없이 돌아요
  const [reps, setReps] = useState(1);
  const sig = c.msgs.map((m) => m.t).join("\u0000") + "|" + c.sep;
  useLayoutEffect(() => {
    const mq = box.current;
    const half = first.current;
    if (!mq || !half) return;
    const fit = () => {
      const unit = half.getBoundingClientRect().width / Math.max(1, Number(half.dataset.reps) || 1);
      if (!unit) return;
      const need = Math.max(1, Math.min(NOTICE_MARQUEE.repsMax, Math.ceil(mq.clientWidth / unit)));
      setReps((r) => (r === need ? r : need));
    };
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(fit);
    ro.observe(mq);
    ro.observe(half);
    return () => ro.disconnect();
  }, [sig]);
  const set = (key: string, hidden: boolean) =>
    c.msgs.map((m, i) => (
      <span key={`${key}-${i}`} className={styles.item}>
        {m.link ? (
          <WLink href={m.link} off={off} className={`${styles.it} ${styles.lk}`} label={NOTICE_W.linkAria(m.t)} hidden={hidden}>
            {m.t}
          </WLink>
        ) : (
          <span className={styles.it}>{m.t}</span>
        )}
        {c.sep && <span className={styles.sp}>{c.sep}</span>}
      </span>
    ));
  const half = (copy: boolean) => (
    <span ref={copy ? undefined : first} className={styles.half} aria-hidden={copy || undefined} data-reps={reps}>
      {Array.from({ length: reps }, (_, r) =>
        r === 0 && !copy ? (
          set("a0", false)
        ) : (
          <span key={`r${r}`} className={styles.half} aria-hidden="true">
            {set(`${copy ? "b" : "a"}${r}`, true)}
          </span>
        ),
      )}
    </span>
  );
  return (
    <div ref={box} className={styles.mq} data-dir={c.dir} data-hp={c.hover_pause ? "1" : undefined} role="marquee" aria-label={label} data-reps={reps}>
      <div className={styles.tr} style={reps > 1 ? { animationDuration: `calc(var(--dur) * ${reps})` } : undefined}>
        {half(false)}
        {half(true)}
      </div>
    </div>
  );
}

export function NoticeBody({ widget: w, editing, mobile }: WidgetBodyProps) {
  const raw = readNotice(w.cfg);
  // 글이 빈 공지(설정에서 막 더한 줄)는 흐르는 글에 넣지 않아요
  const c: NoticeCfg = { ...raw, msgs: raw.msgs.filter((m) => m.t.trim()) };
  const layout = (["text", "bar", "tick", "tape", "win"] as const).find((l) => l === w.layout) ?? "text";
  const look = noticeLook(c, layout);
  const placed = layout === "text" || layout === "tick" || layout === "tape";
  // 글자색: 홈 테마 = 글씨만 · 테이프는 테마 글씨 색, 전광판은 테마 포인트 색(시안 8-13) / 따로 정하기 = 고른 색
  const nc = c.color === "custom" ? c.color_v : layout === "tick" ? "var(--c-ac)" : layout === "win" ? "var(--tx)" : "var(--c-tx)";
  const style = {
    "--nc": nc,
    "--dur": `${noticeSeconds(c, look.fs)}s`,
    "--bb": c.bar_bg,
    "--bt": luminance(c.bar_bg) > 0.4 ? "#111111" : "#ffffff",
    fontSize: `${look.fs}px`,
    fontFamily: FONT[look.font],
    transform: placed && !mobile && look.rot ? `rotate(${look.rot}deg)` : undefined,
  } as CSSProperties;
  const label = layoutLabel("notice", layout);
  const empty = c.msgs.length === 0;
  const line: ReactNode = empty ? <p className={styles.empty}>{editing ? NOTICE_W.emptyEdit : NOTICE_W.empty}</p> : <Marquee c={c} off={editing} label={label} />;

  if (layout === "win") {
    return (
      <div className={styles.win} style={style} data-testid="notice-widget" data-layout="win">
        <div className={styles.hd}>
          <Megaphone />
          <span>{NOTICE_W.winHead(c.msgs.length)}</span>
        </div>
        {line}
        {!empty && (
          <ol className={styles.all} aria-label={NOTICE_W.all}>
            {c.msgs.map((m, i) => (
              <li key={i}>
                <b>{String(i + 1).padStart(2, "0")}</b>
                {m.link ? (
                  <WLink href={m.link} off={editing} className={styles.lk} label={NOTICE_W.linkAria(m.t)}>
                    {m.t}
                  </WLink>
                ) : (
                  <span>{m.t}</span>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    );
  }

  if (layout === "bar") {
    return (
      <div className={styles.bar} style={style} data-testid="notice-widget" data-layout="bar">
        <span className={styles.ic}>
          <Megaphone />
        </span>
        {line}
      </div>
    );
  }

  return (
    <div className={styles.placed} data-layout={layout} data-tape={layout === "tape" ? c.tape : undefined} data-mobile={mobile ? "1" : undefined} style={style} data-testid="notice-widget">
      {line}
    </div>
  );
}
