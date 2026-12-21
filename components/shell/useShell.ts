"use client";

/**
 * 앱 틀이 같이 쓰는 자료 — PC 메뉴줄 · 모바일 머리줄 · 모바일 홈의 탭이 같은 목록을 그려요(화면 하나 = 코드 하나 · R9 ④).
 *
 * - 게시판: 문(list_boards)이 **내가 볼 수 있는 게시판만** 줘요(D4 5-1). 메뉴에는 "메뉴에 보이기" · 바탕화면에는 "홈 바탕화면에 폴더로"를 켠 것만.
 * - 계정 칸(로고 ▾ · 모바일 메뉴 탭): 한 사람에게 맞는 것만(R7 5장 · D4 5-1).
 *   손님 = 로그인 / 승인 대기 = 안내 한 줄 + 로그아웃 / 멤버 = 내 정보 + 로그아웃 / 세계 전용 멤버 = 내 세계 + 내 정보 + 로그아웃 / 공동 작성자 · 주인 = 제어판 + 로그아웃.
 * 버튼마다 권한 함수(can)를 거쳐요 — 역할 이름을 여기서 견주지 않아요.
 */

import { usePathname, useRouter } from "next/navigation";
import { useMemo } from "react";
import { isOk } from "@/lib/auth/can";
import { list_boards, sign_out } from "@/lib/data";
import type { BoardItem } from "@/lib/data/types";
import { useCan, useDoor, useViewer } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { KIND_LABEL, SHELL } from "@/lib/text/shell";
import { WORLD_UI } from "@/lib/world/built";
import { useToast } from "@/components/common/toast/ToastProvider";
import { toastAfterNav } from "./navToast";

export type Entry =
  | { key: string; kind: "link"; label: string; href: string; sub?: string }
  | { key: string; kind: "external"; label: string; href: string; newTab: boolean; sub?: string }
  | { key: string; kind: "action"; label: string; run: () => void | Promise<void> }
  | { key: string; kind: "note"; label: string };

/** 바깥 링크는 https 주소만 열어요(URL_RULE · 저장할 때도 검사하지만 그릴 때 한 번 더) */
export function safeExternal(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** 게시판 · 바깥 링크 한 줄 → 메뉴 칸 */
export function boardEntry(b: BoardItem): Entry | null {
  if (b.t === "link") {
    const href = safeExternal(b.url);
    return href ? { key: b.id, kind: "external", label: b.name, href, newTab: b.new_tab, sub: SHELL.externalLink } : null;
  }
  return { key: b.id, kind: "link", label: b.name, href: ROUTES.board(b.id), sub: b.kind ? KIND_LABEL[b.kind] : undefined };
}

export function useBoards() {
  const q = useDoor<BoardItem[]>("list_boards", [], list_boards);
  const all = useMemo(() => (q.data?.ok ? q.data.data : []), [q.data]);
  const menu = useMemo(() => all.filter((b) => b.in_menu).map(boardEntry).filter((e): e is Entry => e !== null), [all]);
  const desk = useMemo(() => all.filter((b) => b.on_desk), [all]);
  return { ready: !!q.data, menu, desk };
}

export function useAccountEntries(): Entry[] {
  const ask = useCan();
  const { data } = useViewer();
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const viewer = data?.ok ? data.data : null;
  const loggedIn = !!viewer?.id;
  const rejected = viewer?.rejected === true;

  return useMemo(() => {
    const out: Entry[] = [];
    if (!loggedIn) {
      out.push({ key: "login", kind: "link", label: SHELL.login, href: ROUTES.login(pathname ?? "/") });
      return out;
    }
    // 승인 대기 · 거절됨: 결과 화면으로 가는 한 줄(F6 — 시안 13-1의 그 화면)
    if (isOk(ask("account.cancel"))) out.push({ key: "pending", kind: "link", label: rejected ? SHELL.rejectedLine : SHELL.pendingLine, href: ROUTES.joinWait });
    if (WORLD_UI && isOk(ask("world.menu"))) out.push({ key: "worlds", kind: "link", label: SHELL.myWorlds, href: ROUTES.myWorlds });
    if (isOk(ask("admin.misc"))) out.push({ key: "admin", kind: "link", label: SHELL.controlPanel, href: ROUTES.admin() });
    else if (isOk(ask("account.self"))) out.push({ key: "me", kind: "link", label: SHELL.myInfo, href: ROUTES.me });
    out.push({
      key: "logout",
      kind: "action",
      label: SHELL.logout,
      run: async () => {
        await sign_out();
        if (pathname === ROUTES.home) toast.show(SHELL.loggedOut);
        else {
          toastAfterNav(SHELL.loggedOut);
          router.push(ROUTES.home);
        }
      },
    });
    return out;
  }, [ask, loggedIn, pathname, router, toast, rejected]);
}

/** 알림 종(로그인한 사람만 — D4 5-1 · 9장) */
export function useCanNotify(): boolean {
  const ask = useCan();
  return isOk(ask("notify.own"));
}
