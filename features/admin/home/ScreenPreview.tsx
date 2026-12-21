"use client";

/**
 * 제어판 › 바탕 · 효과 › 화면 미리보기(F20 ② 고침 · 2026-12-07 "지금 미리보기는 비율이 다른 것 같아서").
 *
 * - 실제 화면 크기의 판(PC = 지금 이 창 · 폰 = 390 × 844)을 그대로 그린 뒤 칸 폭에 맞게 줄여요 → 비율 · 무늬 칸 · 아이콘 크기가 진짜와 같아요.
 * - 바탕은 홈과 같은 그림(Wallpaper의 preview — 맞춤 셈도 같음) · 메뉴줄 · 아래 탭은 자리만 · 폴더는 이 홈의 바탕화면 폴더(이름 · 그림 아이콘).
 * - 고치는 중인 값(테마 색 · 바탕 · 맞춤 · 아이콘 크기)을 그대로 보여 줘요(저장 전).
 */

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { FolderGlyph } from "@/components/shell/home/HomeScreen";
import { Wallpaper } from "@/components/shell/home/Wallpaper";
import { boardEntry, useBoards } from "@/components/shell/useShell";
import { FolderPicture } from "@/features/widgets/icons/IconDecorate";
import { WALL_ADJ } from "@/lib/config/limits";
import type { ThemeRow } from "@/lib/data/types";
import { phoneIconScale } from "@/lib/shell/iconSize";
import type { WallDevice } from "@/lib/shell/wallLook";
import styles from "./preview.module.css";

/** PC 화면 비율 = 지금 이 창(세로로 긴 창 · 서버에서는 16:10) */
const PC_FALLBACK = { w: 1440, h: 900 };
function subscribeSize(fn: () => void) {
  window.addEventListener("resize", fn);
  return () => window.removeEventListener("resize", fn);
}
const sizeKey = () => `${window.innerWidth}x${window.innerHeight}`;

export function usePcScreen(): { w: number; h: number } {
  const key = useSyncExternalStore(subscribeSize, sizeKey, () => `${PC_FALLBACK.w}x${PC_FALLBACK.h}`);
  const [w, h] = key.split("x").map(Number) as [number, number];
  // 폰 · 세로로 긴 창에서 PC 미리보기를 열면 16:10으로
  if (!w || !h || w / h < 1.2) return PC_FALLBACK;
  return { w: Math.min(2560, Math.max(1024, w)), h: Math.round(Math.min(2560, Math.max(1024, w)) / (w / h)) };
}

export function screenOf(device: WallDevice, pc: { w: number; h: number }) {
  return device === "pc" ? pc : WALL_ADJ.phone;
}

/** 바탕 판의 비율(가로 ÷ 세로) — 바탕 판은 화면 높이(100dvh)만큼이라 화면 비율과 같아요 */
export function wallRatio(device: WallDevice, pc: { w: number; h: number }): number {
  const s = screenOf(device, pc);
  return s.w / s.h;
}

type Props = {
  colors: ThemeRow["colors"];
  wall: ThemeRow["wall"];
  device: WallDevice;
  /** 몇 번째 사진 */
  index: number;
  iconSize: number;
  testId?: string;
};

const BAR = { pc: 32, mob: 44 } as const;
const TABS = 57;

export function ScreenPreview({ colors, wall, device, index, iconSize, testId }: Props) {
  const pc = usePcScreen();
  const screen = screenOf(device, pc);
  const outer = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  const { desk } = useBoards();
  const folders = desk.map((b) => ({ b, e: boardEntry(b) })).filter((x) => x.e !== null);

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const measure = () => setK(el.clientWidth / screen.w);
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [screen.w]);

  const vars = {
    "--c-bg": colors.bg,
    "--c-sf": colors.sf,
    "--c-tx": colors.tx,
    "--c-ac": colors.ac,
    "--icon-s": iconSize / 100,
    "--icon-s-m": phoneIconScale(iconSize),
    // 줄여 그리면 1px 선이 사라져요(2026-12-07 "모눈 · 점을 눌러도 반영이 안 된 듯") → 줄인 만큼 굵혀 화면에서 1px로
    "--wall-line": k > 0 ? `${Math.min(6, 1 / k).toFixed(2)}px` : "1px",
  } as CSSProperties;
  const bar = BAR[device];

  return (
    <div
      ref={outer}
      className={styles.outer}
      style={{ aspectRatio: `${screen.w} / ${screen.h}` }}
      data-device={device}
      data-testid={testId}
      data-ratio={(screen.w / screen.h).toFixed(3)}
      aria-hidden="true"
    >
      <div className={styles.screen} style={{ ...vars, width: screen.w, height: screen.h, transform: `scale(${k})` }}>
        {/* 바탕 판 = 메뉴줄 아래부터 화면 높이만큼(홈과 같음) */}
        <div className={styles.stage} style={{ top: bar, height: screen.h }}>
          <Wallpaper wall={wall} preview={{ device, index }} />
        </div>
        <div className={styles.bar} style={{ height: bar }} />
        {device === "pc" ? (
          <div className={styles.desk} style={{ top: bar }}>
            {folders.map(({ b, e }) => (
              <span key={e!.key} className={styles.folder}>
                <FolderPicture icon={b.icon} fallback={<FolderGlyph />} />
                <span className={styles.name}>{e!.label}</span>
              </span>
            ))}
          </div>
        ) : (
          <>
            <div className={styles.mdesk} style={{ top: bar + 16 }}>
              {folders.map(({ b, e }) => (
                <span key={e!.key} className={styles.mfolder}>
                  <FolderPicture icon={b.icon} fallback={<FolderGlyph />} />
                  <span className={styles.mname}>{e!.label}</span>
                </span>
              ))}
            </div>
            <div className={styles.tabs} style={{ height: TABS }} />
          </>
        )}
      </div>
    </div>
  );
}
