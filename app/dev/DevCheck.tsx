"use client";

import Link from "@/components/common/Link";
import { useEffect, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons/Icon";
import { ICON_PATHS, type IconName } from "@/components/icons/paths";
import { ENGINE_NAME, ENGINE_VERSION } from "@/lib/config/keys";
import { SHADOW_STEPS, TOUCH_MIN, SCREEN_W } from "@/lib/config/limits";
import styles from "./dev.module.css";

/** 색 4개를 바꿔 보는 예시(진짜 테마는 F5 · F20에서 — 여기 값은 확인용 예시) */
const SAMPLE_THEMES = [
  { name: "종이", bg: "#ebe6dd", sf: "#fffdf8", tx: "#1d1b18", ac: "#c4553f" },
  { name: "밤", bg: "#1f2433", sf: "#2a3042", tx: "#eef0f6", ac: "#9fb4ff" },
  { name: "라벤더", bg: "#ece8f4", sf: "#fbf9ff", tx: "#2b2438", ac: "#8c6cc6" },
] as const;

const COLOR_NAMES = [
  { key: "bg", label: "바탕" },
  { key: "sf", label: "면" },
  { key: "tx", label: "글씨" },
  { key: "ac", label: "포인트" },
] as const;

const SHADOW_LABEL: Record<number, string> = { 0: "없음", 2: "얇게", 4: "기본", 6: "두껍게" };

export function DevCheck() {
  const [themeIndex, setThemeIndex] = useState(0);
  const [shadow, setShadow] = useState<number>(4);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const update = () => setWidth(window.innerWidth);
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const theme = SAMPLE_THEMES[themeIndex] ?? SAMPLE_THEMES[0];
  const vars = {
    "--c-bg": theme.bg,
    "--c-sf": theme.sf,
    "--c-tx": theme.tx,
    "--c-ac": theme.ac,
    "--shadow-step": `${shadow}px`,
  } as CSSProperties;

  const iconNames = Object.keys(ICON_PATHS) as IconName[];

  return (
    <div className={styles.page} style={vars}>
      <header className={styles.top}>
        <Link href="/" className={styles.back}>
          <Icon name="arrowLeft" size={18} />
          <span>홈으로</span>
        </Link>
        <h1 className={styles.h1}>확인용 화면</h1>
        <Link href="/dev/data" className={styles.back}>
          <Icon name="eye" size={18} />
          <span>가짜 자료 들여다보기 (F1)</span>
        </Link>
        <Link href="/dev/parts" className={styles.back}>
          <Icon name="sparkle" size={18} />
          <span>공통 부품 눌러 보기 (F2)</span>
        </Link>
        <Link href="/dev/list" className={styles.back}>
          <Icon name="menu" size={18} />
          <span>목록 틀 눌러 보기 (F3)</span>
        </Link>
        <Link href="/dev/media" className={styles.back}>
          <Icon name="image" size={18} />
          <span>그림과 글 눌러 보기 (F4)</span>
        </Link>
        <Link href="/dev/shell" className={styles.back}>
          <Icon name="music" size={18} />
          <span>앱 틀 눌러 보기 (F5)</span>
        </Link>
        <Link href="/dev/doors" className={styles.back}>
          <Icon name="lock" size={18} />
          <span>로그인과 문 눌러 보기 (F6)</span>
        </Link>
        <Link href="/dev/posting" className={styles.back}>
          <Icon name="pencil" size={18} />
          <span>포스팅 게시판 눌러 보기 (F7)</span>
        </Link>
        <Link href="/dev/pair" className={styles.back}>
          <Icon name="stack" size={18} />
          <span>페어 게시판 눌러 보기 (F11)</span>
        </Link>
        <Link href="/dev/session" className={styles.back}>
          <Icon name="clock" size={18} />
          <span>세션 게시판 눌러 보기 (F13)</span>
        </Link>
        <p className={styles.meta}>
          엔진 {ENGINE_NAME} · {ENGINE_VERSION} · 지금 화면 폭 {width ?? "…"}px (기준 PC {SCREEN_W.pc} · 모바일{" "}
          {SCREEN_W.mobile})
        </p>
      </header>

      <section className={styles.box} aria-labelledby="sec-color">
        <h2 id="sec-color" className={styles.h2}>
          테마 색 4개
        </h2>
        <p className={styles.note}>예시 테마를 누르면 이 화면 전체의 색이 바뀌어요. 진짜 테마는 제어판에서 정해요.</p>
        <div className={styles.row} role="group" aria-label="예시 테마">
          {SAMPLE_THEMES.map((t, i) => (
            <button
              key={t.name}
              type="button"
              className={styles.choice}
              aria-pressed={i === themeIndex}
              onClick={() => setThemeIndex(i)}
            >
              {t.name}
            </button>
          ))}
        </div>
        <ul className={styles.swatches}>
          {COLOR_NAMES.map((c) => (
            <li key={c.key} className={styles.swatch}>
              <span className={styles.chip} style={{ background: `var(--c-${c.key})` }} />
              <span>{c.label}</span>
              <code className={styles.code}>{theme[c.key]}</code>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.box} aria-labelledby="sec-shadow">
        <h2 id="sec-shadow" className={styles.h2}>
          창 그림자
        </h2>
        <p className={styles.note}>누르면 이 화면의 상자들 그림자가 바뀌어요. 테두리는 늘 1.5px이에요.</p>
        <div className={styles.row} role="group" aria-label="창 그림자">
          {SHADOW_STEPS.map((s) => (
            <button
              key={s}
              type="button"
              className={styles.choice}
              aria-pressed={s === shadow}
              onClick={() => setShadow(s)}
            >
              {SHADOW_LABEL[s]} {s}px
            </button>
          ))}
        </div>
      </section>

      <section className={styles.box} aria-labelledby="sec-icon">
        <h2 id="sec-icon" className={styles.h2}>
          아이콘 {iconNames.length}개
        </h2>
        <p className={styles.note}>모두 선 그림이고 글씨 색을 따라가요. 이모지는 쓰지 않아요.</p>
        <ul className={styles.icons}>
          {iconNames.map((n) => (
            <li key={n} className={styles.icon}>
              <Icon name={n} size={24} />
              <span className={styles.iconName}>{n}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.box} aria-labelledby="sec-touch">
        <h2 id="sec-touch" className={styles.h2}>
          누르는 자리
        </h2>
        <p className={styles.note}>폰에서 버튼은 가로 · 세로 {TOUCH_MIN}px보다 작지 않아요.</p>
        <div className={styles.row}>
          <button type="button" className={styles.choice}>
            <Icon name="check" size={18} />
            <span>글자 버튼</span>
          </button>
          <button type="button" className={styles.iconButton} aria-label="아이콘만 있는 버튼">
            <Icon name="close" size={18} />
          </button>
        </div>
      </section>
    </div>
  );
}
