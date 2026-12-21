/**
 * 표의 한 줄 → 권한 함수가 보는 모양으로 바꾸기.
 * 서버(백엔드)에서는 이 자리가 DB 함수(my_role · has_delegate · can_read_post)가 돼요(D2 12장 A · D3 16장 C).
 */

import type { PostTarget, Viewer } from "@/lib/auth/types";
import { DELEGATE_KEYS, type DelegateKey, type Role } from "@/lib/config/keys";
import { boardTarget, postTargetOf } from "../readCore";
import type { FakeDb, MemberRow, PostRow, ViewerInfo } from "../types";
import { getSession, hasPass } from "./store";

const noDelegates = () => Object.fromEntries(DELEGATE_KEYS.map((k) => [k, false])) as Record<DelegateKey, boolean>;

/** 멤버 표의 상태 → 권한 함수의 역할. 거절됨은 승인 대기와 같은 답(D7 9장 5번) */
function roleOf(m: MemberRow | undefined): Role {
  if (!m) return "guest";
  return m.role === "rejected" ? "pending" : m.role;
}

/** 지금 묻는 사람 — 역할과 맡기기 값은 물을 때마다 자료에서 새로 읽어요(D2 12장 A) */
export function currentViewer(d: FakeDb): Viewer {
  const s = getSession();
  return viewerFor(d, s.id, s.keepLogin);
}

/**
 * 어떤 사람(번호)으로 묻기 — 알림을 받을 사람이 "그 순간 그것을 볼 수 있나"를 볼 때 써요(D8 4-3).
 * 비밀번호를 푼 통과표는 그 사람의 브라우저에만 있어서 여기에는 없어요(서버도 모름 — X1-83).
 */
export function viewerFor(d: FakeDb, id: string | null, keepLogin = false): Viewer {
  const m = id ? d.members.find((x) => x.id === id) : undefined;
  if (!m) return { id: null, role: "guest", delegate: noDelegates(), keepLogin: false };
  const role = roleOf(m);
  const delegate = role === "co" ? { ...d.home_private.delegates } : role === "owner" ? Object.fromEntries(DELEGATE_KEYS.map((k) => [k, true])) as Record<DelegateKey, boolean> : noDelegates();
  return { id: m.id, role, delegate, keepLogin };
}

export function viewerInfo(d: FakeDb, v: Viewer): ViewerInfo {
  const m = v.id ? d.members.find((x) => x.id === v.id) : undefined;
  return { id: v.id, role: v.role, nickname: m?.nickname ?? null, delegate: { ...v.delegate }, keepLogin: v.keepLogin === true, rejected: m?.role === "rejected" };
}

/** 게시판 줄 → 권한 함수의 모양(서버 문과 같이 씀 — lib/data/readCore.ts) */
export { boardTarget };

export function isOwnerId(d: FakeDb, id: string | null): boolean {
  return id !== null && d.members.some((m) => m.id === id && m.role === "owner");
}

export function postTarget(d: FakeDb, p: PostRow): PostTarget | null {
  const b = d.boards.find((x) => x.id === p.board_id);
  if (!b) return null;
  const rev = d.post_secrets.find((s) => s.post_id === p.id)?.rev ?? 0;
  return postTargetOf(p, b, isOwnerId(d, p.author_id), hasPass(p.id, rev));
}

export function nicknameOf(d: FakeDb, id: string | null): string | null {
  if (!id) return null;
  return d.members.find((m) => m.id === id)?.nickname ?? null;
}
