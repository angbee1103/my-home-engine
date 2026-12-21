"use client";

/**
 * 이 기기에서 기기 알림 켜기 / 끄기(F22 · D8 4-5 · X1-14) — 알림 설정 › 받는 방법 · 기기 알림 첫 안내 줄이 같이 써요.
 *
 * 못 켜는 까닭(보이되 막힘 + 까닭 — D4 3-8) 넷:
 *   아이폰 · 아이패드의 브라우저 안(홈 화면에 추가한 앱에서) · 전에 거절함 · 알림을 못 받는 브라우저 · 로그인 유지 없이 들어옴(권한 함수 push.enable).
 * 켜는 차례: 브라우저가 묻는 창(허용) → 서버의 공개 열쇠로 구독(진짜 서버 — B13) → 문 push_device_add(이 기기의 주소 · 열쇠 둘).
 * 가짜 자료는 공개 열쇠가 없어서(push_key = null) 이 기기의 주소 흉내만 적어요.
 */

import { useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { notify_prefs_get, push_device_add, push_device_remove } from "@/lib/data";
import { useCan, useRefreshDoors } from "@/lib/data/useDoor";
import { askPermission, deviceEndpoint, deviceLabel, ensureDeviceEndpoint, permissionState, pushSupport, subscribeDevice, unsubscribeDevice, type PushSupport } from "@/lib/notify/device";
import { SET } from "@/lib/text/notify";
import { reasonText, type BlockKey } from "@/lib/text/reasons";

const noop = () => () => {};

/** 이 화면 어디서든 켜는 중이면 한 번만(안내 줄 · 알림 설정이 같이 눌려도) */
let running = false;

/** 브라우저 쪽 까닭 — 처음 그릴 때(서버)는 "못 받음"으로(그 뒤 바로 진짜 값) */
export function usePushSupport(tick = 0): PushSupport {
  // tick이 바뀌면(브라우저가 묻는 창을 닫은 뒤) 다시 읽어요
  void tick;
  return useSyncExternalStore(noop, pushSupport, () => "push_unsupported");
}

export function usePush() {
  const ask = useCan();
  const toast = useToast();
  const refresh = useRefreshDoors();
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const support = usePushSupport(tick);
  const a = ask("push.enable");
  const reason: BlockKey | null = support !== "ok" ? support : a.result === "blocked" ? a.reason : a.result === "ok" ? null : "push_unsupported";

  const enable = async (): Promise<boolean> => {
    if (reason) {
      toast.show(reasonText(reason));
      return false;
    }
    if (running) {
      toast.show(SET.pushBusy);
      return false;
    }
    running = true;
    setBusy(true);
    try {
      return await turnOn();
    } finally {
      running = false;
      setBusy(false);
    }
  };

  /** 켜는 차례 — 어느 단계에서 멈췄는지 알림 글에 적어요(B13 기기 확인 · 말없이 멈추지 않게) */
  const turnOn = async (): Promise<boolean> => {
    // 누른 것이 바로 보이게 — 허용 창을 기다리는 동안에도
    toast.show(SET.pushWorking);
    const asked = await askPermission();
    setTick((x) => x + 1);
    if (asked !== "granted") {
      toast.show(asked === "denied" || asked === "default" ? SET.pushRefused : SET.pushFailedAt("permission", `${asked} · ${permissionState()}`));
      return false;
    }
    // 서버의 공개 열쇠가 있으면 진짜로 구독해요(없으면 가짜 자료 — 주소 흉내)
    const pre = await notify_prefs_get(deviceEndpoint()).catch(() => null);
    if (!pre || !pre.ok) {
      toast.show(SET.pushFailedAt("key", pre ? "blocked" : "network"));
      return false;
    }
    const key = pre.data.push_key;
    let input: { endpoint: string; ua: string; keys?: { p256dh: string; auth: string } } = { endpoint: ensureDeviceEndpoint(), ua: deviceLabel() };
    if (key) {
      const sub = await subscribeDevice(key);
      if (!sub.ok) {
        toast.show(SET.pushFailedAt(sub.step, sub.detail));
        return false;
      }
      input = { endpoint: sub.sub.endpoint, ua: deviceLabel(), keys: sub.sub.keys };
    }
    const r = await push_device_add(input).catch(() => null);
    if (!r || !r.ok) {
      toast.show(r && !r.ok && r.reason ? reasonText(r.reason as BlockKey) : SET.pushFailedAt("save", r ? "invalid" : "network"));
      return false;
    }
    await refresh().catch(() => {});
    toast.show(SET.pushOn);
    return true;
  };

  const disable = async (): Promise<void> => {
    const ep = deviceEndpoint();
    if (ep) {
      const r = await push_device_remove(ep).catch(() => null);
      if (!r || !r.ok) {
        toast.show(SET.saveFailed);
        return;
      }
    }
    if (ep?.startsWith("https://")) await unsubscribeDevice(); // 진짜 구독만(가짜 자료의 주소 흉내는 풀 것이 없어요)
    await refresh();
    toast.show(SET.pushOff);
  };

  return { support, reason, busy, enable, disable };
}
