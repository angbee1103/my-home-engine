"use client";

/**
 * 알림 창 · 알림 설정 창 — 맨 바깥 틀에 하나씩만(F22). 메뉴줄 · 모바일 머리줄 · 내 정보 · 첫 안내 줄이 notifyUi로 열어요.
 * 로그인한 사람(notify.own)에게만 그려요. 보는 사람이 바뀌면 열린 창을 닫아요(옛 사람의 알림이 남지 않게 — X1-80).
 * 종 숫자를 다시 받는 때도 여기 한 곳에서 정해요(useBellRefresh — 종 단추가 PC · 폰 두 자리에 있어도 한 번만).
 */

import { useEffect } from "react";
import { isOk } from "@/lib/auth/can";
import { useCan, useSessionVersion } from "@/lib/data/useDoor";
import { BellDialog } from "./BellDialog";
import { SettingsDialog } from "./SettingsDialog";
import { closeNotify, useNotifyUi } from "./notifyUi";
import { useBellRefresh } from "./useBellRefresh";
import { usePushResync } from "./usePush";

export function NotifyHost() {
  const ui = useNotifyUi();
  const ask = useCan();
  const version = useSessionVersion();
  const can = isOk(ask("notify.own"));
  useEffect(() => {
    closeNotify();
  }, [version]);
  useBellRefresh(can); // 종 숫자가 저절로 늘기(기기 알림 신호 · 화면으로 돌아옴 · 보이는 동안 NOTI_POLL마다 — B13)
  usePushResync(isOk(ask("push.enable")), version); // 이 기기의 알림 주소가 바뀌었으면 다시 등록(같으면 서버를 안 부름)
  if (!can) return null;
  return (
    <>
      <BellDialog open={ui.bell} />
      <SettingsDialog tab={ui.settings} />
    </>
  );
}
