"use client";
/**
 * GM 모드(확인 2026-12-20 · D11-W5-3 14장) — GM 쪽이 대화창의 "말하는 이"를 **시스템 계정**으로 골랐을 때만 GM 도구가 보여요.
 * 자기 캐릭터로 고르면(캐릭터 모드) 그 캐릭터는 일반 참여자처럼 놀아요: 지도 이동은 연결 · 조건 · 비용 · 턴을 보고,
 * GM 비상구 · 지도의 GM 표시 · 막다른 곳 점검 · 진행 강제 종료 · 제한시간 멈추기 · 남의 가방 · 연습 단추 · GM 말하기 · 행동 횟수 채우기가 숨어요.
 * GM에게만 보이는 줄(퍼즐 정답 · 숨긴 판정 결과 등)은 그대로 보여요. 권한 자체는 서버가 따로 봐요(화면 숨김은 권한이 아니에요).
 * 대화창(Talk)이 지금 말하는 이로 정하고, 같은 화면의 상태 칸 · 지도 탭이 읽어요.
 */
import { createContext, useContext } from "react";

export type GmMode = { on: boolean; set: (on: boolean) => void };
export const GmModeContext = createContext<GmMode>({ on: true, set: () => undefined });
/** GM 도구를 보여 줄까 — GM 쪽이 아니면 늘 false */
export function useGmOn(gm: boolean): boolean {
  const m = useContext(GmModeContext);
  return gm && m.on;
}
export const useGmMode = (): GmMode => useContext(GmModeContext);
