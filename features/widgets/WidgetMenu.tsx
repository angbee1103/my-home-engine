"use client";

/**
 * 메뉴줄 "위젯 ▾"(시안 1-1 · D4 5-1 · 23 문서 8장 F16).
 * - 지금 테마에 꺼낸 위젯을 하나씩 — 누르면 그 위젯을 찾아 반짝여요. [×]로 잠깐 닫았던 위젯은 누르면 다시 열려요.
 * - 내 화면에서 위젯을 옮기거나 크기를 바꿨으면 [원래 배치로](새로고침과 같음 · 누구나).
 * - 주인 · "테마 · 꾸미기"를 맡은 공동 작성자에게만 아래 [위젯 서랍].
 * - 손님에게도 보여요(넣어 둔 위젯 · 못 보는 D-day는 목록에 없어요).
 */

import { usePathname, useRouter } from "next/navigation";
import { MenuAction, MenuNote, MenuSep } from "@/components/shell/Dropdown";
import { ROUTES } from "@/lib/routes";
import { WMENU } from "@/lib/text/widgets";
import { KINDS } from "@/lib/widgets/kinds";
import { useDrawer } from "./drawer/DrawerProvider";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useWidgetView, widgetView } from "./viewState";
import { stickerBus, useStickerBus } from "./stickers/stickerBus";
import { useWidgetVisible } from "./WidgetDesk";

export function WidgetMenuItems({ onDone }: { onDone: () => void }) {
  const d = useDrawer();
  const view = useWidgetView();
  const stk = useStickerBus();
  const stkLocal = stk.local.size > 0 || stk.localAdded.length > 0 || stk.localGone.size > 0;
  const visible = useWidgetVisible();
  const router = useRouter();
  const toast = useToast();
  const pathname = usePathname();
  const outs = d.widgets.filter((w) => w.out && visible(w)).sort((a, b) => a.y - b.y || a.x - b.x);
  const anyClosed = outs.some((w) => view.closed.has(w.id));

  const go = (id: string) => {
    if (pathname !== ROUTES.home) {
      router.push(ROUTES.home);
      // 홈이 그려진 다음에 찾아요
      window.setTimeout(() => d.find(id), 300);
    } else d.find(id);
  };

  return (
    <>
      {outs.length === 0 && <MenuNote>{WMENU.none}</MenuNote>}
      {anyClosed && <MenuNote>{WMENU.closedNote}</MenuNote>}
      {outs.map((w) => {
        const closed = view.closed.has(w.id);
        return (
          <MenuAction
            key={w.id}
            label={w.name}
            sub={`${KINDS[w.kind].label} · ${closed ? WMENU.closed : WMENU.open}`}
            ariaLabel={closed ? WMENU.reopen(w.name) : undefined}
            onSelect={() => go(w.id)}
            onDone={onDone}
          />
        );
      })}
      {(view.local.size > 0 || stkLocal) && !d.editing && (
        <>
          <MenuSep />
          <MenuAction
            label={WMENU.resetLocal}
            sub={WMENU.resetLocalSub}
            onSelect={() => {
              widgetView.clearLocal();
              stickerBus.clearLocal();
              toast.show(WMENU.resetLocalDone);
            }}
            onDone={onDone}
          />
        </>
      )}
      {d.manage && (
        <>
          <MenuSep />
          <MenuAction label={WMENU.drawer} onSelect={d.open} onDone={onDone} />
        </>
      )}
    </>
  );
}
