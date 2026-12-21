"use client";

/**
 * 제어판 › 멤버의 "고치는 중" 값(F21 ① · 시안 12-5 showSave · D4 8장 저장 규칙).
 *
 * - 가입 방식(가입 받기 · 가입 질문 · 연령 안내)과 맡기기 스위치는 [저장]을 눌러야 홈에 걸려요.
 *   홈 · 테마 · 게시판 구역과 같은 [저장] 줄 하나 · 같은 "나갈 때 묻기"로 묶여요(useAllDrafts).
 * - 역할 바꾸기 · 내보내기 · 승인 · 거절 · 초대 코드 만들기 / 지우기 · 다시 정하기 코드는 확인 창 뒤 바로(문을 바로 불러요).
 * - "바뀐 곳" 수: 가입 방식 칸마다 하나(받기 · 질문 · 연령 안내 켬 · 문장) + 맡기기 하나(시안 dirty()와 같은 셈).
 * - 고칠 곳: 연령 안내를 켰는데 문장이 비었음 → 저장을 막고 [고칠 곳]이 가입 방식 탭으로.
 * 누가: 가입 방식 = join.config · 맡기기 = 주인만(delegate.manage) — 문이 한 번 더 봐요.
 */

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { isOk } from "@/lib/auth/can";
import { DELEGATE_KEYS_V1, type DelegateKey } from "@/lib/config/keys";
import { delegate_get, delegate_set, join_config_get, join_config_set } from "@/lib/data";
import type { JoinConfig, JoinMode } from "@/lib/data/types";
import { useCan, useDoor, useRefreshDoors } from "@/lib/data/useDoor";
import { cleanName } from "@/lib/text/names";
import { ADMIN_MEMBERS as T } from "@/lib/text/adminMembers";

export type JoinEdit = { mode: JoinMode; join_q: string; age_on: boolean; age_text: string };
export type Delegates = Record<DelegateKey, boolean>;
export type MemberTab = "list" | "pending" | "join" | "delegate";
export type MemberFix = { label: string; tab: MemberTab };

const JOIN_KEYS = ["mode", "join_q", "age_on", "age_text"] as const;

type Api = {
  canJoin: boolean;
  canDelegate: boolean;
  /** 서버 값(초대 코드 목록 포함) */
  joinServer: JoinConfig | null;
  join: JoinEdit | null;
  setJoin(patch: Partial<JoinEdit>): void;
  delegates: Delegates | null;
  setDelegates(next: Delegates): void;
  changed: number;
  fixes: MemberFix[];
  save(): Promise<boolean>;
  revert(): void;
  reload(): Promise<void>;
};

const Ctx = createContext<Api | null>(null);

export function useMemberDraft(): Api {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMemberDraft는 MemberDraftProvider 안에서만 써요");
  return v;
}

/** "게시판 설정"이 꺼지면 "게시판 권한 · 지우기"도 같이 꺼져요(D2 3-1) */
export function tidyDelegates(d: Delegates): Delegates {
  return d.boards ? d : { ...d, perm: false };
}

export function MemberDraftProvider({ children }: { children: ReactNode }) {
  const ask = useCan();
  const refresh = useRefreshDoors();
  const canJoin = isOk(ask("join.config"));
  const canDelegate = isOk(ask("delegate.manage"));
  const jq = useDoor<JoinConfig>("join_config_get", [], join_config_get, canJoin);
  const dq = useDoor<Delegates>("delegate_get", [], delegate_get, canDelegate);
  const joinServer = jq.data?.ok ? jq.data.data : null;
  const delServer = dq.data?.ok ? dq.data.data : null;
  const [joinEdit, setJoinEdit] = useState<Partial<JoinEdit>>({});
  const [delEdit, setDelEdit] = useState<Delegates | null>(null);

  const join = useMemo<JoinEdit | null>(
    () => (joinServer ? { mode: joinServer.mode, join_q: joinServer.join_q, age_on: joinServer.age_on, age_text: joinServer.age_text, ...joinEdit } : null),
    [joinServer, joinEdit],
  );
  const delegates = delEdit ?? delServer;

  const setJoin = useCallback((patch: Partial<JoinEdit>) => setJoinEdit((e) => ({ ...e, ...patch })), []);
  const setDelegates = useCallback((next: Delegates) => setDelEdit(tidyDelegates(next)), []);

  const joinDiff = useMemo(() => {
    const out: Partial<JoinEdit> = {};
    if (!joinServer || !join) return out;
    for (const k of JOIN_KEYS) {
      const a = k === "join_q" || k === "age_text" ? cleanName(join[k]) : join[k];
      if (a !== joinServer[k]) (out as Record<string, unknown>)[k] = a;
    }
    return out;
  }, [join, joinServer]);
  const delDiff = useMemo(() => {
    if (!delEdit || !delServer) return null;
    const out: Partial<Delegates> = {};
    for (const k of DELEGATE_KEYS_V1) if (delEdit[k] !== delServer[k]) out[k] = delEdit[k];
    return Object.keys(out).length ? out : null;
  }, [delEdit, delServer]);

  const changed = Object.keys(joinDiff).length + (delDiff ? 1 : 0);

  const fixes = useMemo<MemberFix[]>(() => {
    const f: MemberFix[] = [];
    if (join && Object.keys(joinDiff).length && join.age_on && !cleanName(join.age_text)) f.push({ label: T.fix.ageText, tab: "join" });
    return f;
  }, [join, joinDiff]);

  const revert = useCallback(() => {
    setJoinEdit({});
    setDelEdit(null);
  }, []);

  const reload = useCallback(async () => {
    await Promise.all([canJoin ? jq.refetch() : null, canDelegate ? dq.refetch() : null]);
  }, [canJoin, canDelegate, jq, dq]);

  const save = useCallback(async (): Promise<boolean> => {
    if (fixes.length) return false;
    if (Object.keys(joinDiff).length && canJoin) {
      const r = await join_config_set(joinDiff);
      if (!r.ok) return false;
      setJoinEdit({});
    }
    if (delDiff && canDelegate) {
      const r = await delegate_set(delDiff);
      if (!r.ok) return false;
      setDelEdit(null);
    }
    await refresh(); // 맡기기 · 가입 방식은 다른 화면(로그인 · 메뉴)에도 걸려요
    return true;
  }, [fixes.length, joinDiff, delDiff, canJoin, canDelegate, refresh]);

  const api = useMemo<Api>(
    () => ({ canJoin, canDelegate, joinServer, join, setJoin, delegates, setDelegates, changed, fixes, save, revert, reload }),
    [canJoin, canDelegate, joinServer, join, setJoin, delegates, setDelegates, changed, fixes, save, revert, reload],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}
