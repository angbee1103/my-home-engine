"use client";

/**
 * 홈(시안 1-1 · 1-2 · 1-3) — 화면 하나를 PC와 모바일이 같이 써요(크기만 다르게 — R9 ④).
 *
 * - PC: 바탕화면(바탕 무늬) 왼쪽에 게시판 폴더가 세로로, 위젯은 그 바탕 위 제자리에(F16 — features/widgets).
 * - 모바일: 아래 탭 넷(홈 · 게시판 · 위젯 · 메뉴). 탭은 주소(?tab=)에 있어서 뒤로 가기 · 새로 고치기에도 남아요.
 *   "홈" 탭은 위젯이 위에서 아래로 쌓이고 그 아래 게시판 바로가기 칸.
 * - 아이콘 꾸미기(F16): 켜 있으면 폴더를 눌러도 게시판으로 안 가고 아이콘 창이 떠요.
 * - 흐르는 공지의 "상단 띠"(F18 ②)는 메뉴줄 바로 아래 홈 폭 가득(맨 위 줄 — 모바일은 홈 탭에서만).
 * - 폴더 · 게시판 목록은 문이 준 "내가 볼 수 있는 게시판"만이에요(D4 5-1).
 * - 바탕 바로 위 한 줄(띠): 보안 공지(주인 · F21 ②) 또는 기기 알림 첫 안내(F22) — 한 번에 하나만.
 * - 테마의 화면 효과(F19 ② — components/effects)는 바탕 무늬 위 · 위젯 뒤(또는 앞)에. 모바일은 홈 탭에서만.
 */

import Link from "@/components/common/Link";
import { useRef, useState, type CSSProperties } from "react";
import { HomeFx } from "@/components/effects/ThemeEffects";
import { useQueryParam } from "@/components/common/list/useListQuery";
import type { BoardItem } from "@/lib/data/types";
import { toHomeTab } from "@/lib/routes";
import { phoneIconScale, readIconSize } from "@/lib/shell/iconSize";
import { useNarrow } from "@/lib/shell/useNarrow";
import { useDocTitle } from "@/lib/shell/title";
import { SHELL } from "@/lib/text/shell";
import { HomeBands, MobileWidgetMore, WidgetDesk } from "@/features/widgets/WidgetDesk";
import { SecurityBand, useSecurityBand } from "@/features/admin/trash/SecurityBand";
import { PushHint, usePushHint } from "@/features/notify/PushHint";
import { MobileWidgets } from "@/features/widgets/MobileWidgets";
import { useDrawer } from "@/features/widgets/drawer/DrawerProvider";
import { FolderPicture, IconBar, IconDialog } from "@/features/widgets/icons/IconDecorate";
import { useTheme } from "../ThemeProvider";
import { boardEntry, useBoards, type Entry } from "../useShell";
import { BoardsPanel, MenuPanel } from "./HomePanels";
import { Wallpaper } from "./Wallpaper";
import styles from "./home.module.css";

export function HomeScreen() {
  useDocTitle(null);
  const t = useTheme();
  const tab = toHomeTab(useQueryParam("tab"));
  const narrow = useNarrow();
  const band = useSecurityBand();
  const hint = usePushHint();
  const drawer = useDrawer();
  const { desk } = useBoards();
  const [iconFor, setIconFor] = useState<string | null>(null);
  const folders = desk.map((b) => ({ b, e: boardEntry(b) })).filter((x): x is { b: BoardItem; e: Entry } => x.e !== null);
  const iconMode = drawer.manage && drawer.iconMode;
  const iconSize = readIconSize(t.current?.icon_size);
  const homeRef = useRef<HTMLElement | null>(null);

  // 홈 첫 화면의 띠 한 줄(바탕 위가 아니라 바로 위): 보안 공지(주인에게만 — F21 ②)가 먼저, 없으면 기기 알림 첫 안내(F22 · D8 4-5)
  const showBand = (!!band || hint) && (!narrow || tab === "home");
  return (
    <>
      {showBand ? band ? <SecurityBand notice={band} /> : <PushHint /> : null}
      <main ref={homeRef} className={styles.home} data-tab={tab} data-band={showBand ? "1" : undefined} data-testid="home">
        <Wallpaper wall={t.current?.wall ?? null} />
        {(!narrow || tab === "home") && <HomeFx host={homeRef} />}
        {(!narrow || tab === "home") && <HomeBands />}
        <section className={styles.desk} aria-label={SHELL.homeTab}>
          {narrow && tab === "home" && <WidgetDesk />}
          <nav
            className={styles.folders}
            aria-label={SHELL.boardShortcuts}
            data-testid="folders"
            data-icon-mode={iconMode ? "1" : undefined}
            data-icon-size={iconSize}
            style={{ "--icon-s": iconSize / 100, "--icon-s-m": phoneIconScale(iconSize) } as CSSProperties}
          >
            {folders.map(({ b, e }) => (
              <Folder key={e.key} entry={e} board={b} iconMode={iconMode} onPick={() => setIconFor(b.id)} />
            ))}
          </nav>
          <IconBar />
          {narrow && tab === "home" && <MobileWidgetMore />}
        </section>
        {!narrow && <WidgetDesk />}
        {tab === "boards" && <BoardsPanel />}
        {tab === "widgets" && <MobileWidgets />}
        {tab === "menu" && <MenuPanel />}
        <IconDialog board={iconMode ? (desk.find((b) => b.id === iconFor) ?? null) : null} onClose={() => setIconFor(null)} />
      </main>
    </>
  );
}

function Folder({ entry, board, iconMode, onPick }: { entry: Entry; board: BoardItem; iconMode: boolean; onPick: () => void }) {
  const inner = (
    <>
      <FolderPicture icon={board.icon} fallback={<FolderGlyph />} />
      <span className={styles.folderName}>{entry.label}</span>
    </>
  );
  // 아이콘 꾸미기 중 — 바깥 링크 메뉴는 폴더가 아니라 바탕화면에 안 나와요(t === "board"만 꾸며요)
  if (iconMode && board.t === "board")
    return (
      <button type="button" className={styles.folder} data-pick="1" aria-haspopup="dialog" onClick={onPick}>
        {inner}
      </button>
    );
  if (entry.kind === "external")
    return (
      <a className={styles.folder} href={entry.href} target={entry.newTab ? "_blank" : undefined} rel="noopener noreferrer" aria-label={entry.newTab ? `${entry.label} · ${SHELL.externalLink}` : undefined}>
        {inner}
      </a>
    );
  if (entry.kind !== "link") return null;
  return (
    <Link className={styles.folder} href={entry.href}>
      {inner}
    </Link>
  );
}

/** 폴더 아이콘(시안 1-3 — 면 색으로 채우고 글씨 색 선). 그림으로 바꾸는 "아이콘 꾸미기"는 features/widgets/icons(F16) */
export function FolderGlyph() {
  return (
    <svg className={styles.folderGlyph} viewBox="0 0 34 28" aria-hidden="true">
      <path d="M1.5 4.5h11l3 3h17v18h-31z" fill="var(--c-sf)" stroke="var(--c-tx)" strokeWidth="1.5" />
      <path d="M1.5 9.5h31" stroke="var(--c-tx)" strokeWidth="1.5" />
    </svg>
  );
}
