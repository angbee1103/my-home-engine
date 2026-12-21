/**
 * 관리 기록 목록의 화면 글(백엔드 B3 · 25 문서 9장 ① — 제어판 › 휴지통 · 백업 › [백업] 탭, "백업 기록"과 같은 모양 · 주인만).
 * 시안에 화면이 없어서 백업 기록의 말투를 따랐어요. 일 이름(AUDIT_ACTIONS)마다 한 줄 — 모르는 이름은 "그 밖의 일".
 * 코드 · 비밀번호는 기록에 없어서 여기에도 나올 일이 없어요.
 */

import { DELEGATE_KEYS, ROLES, type DelegateKey, type Role } from "@/lib/config/keys";
import { AUDIT_SHOW } from "@/lib/config/limits";
import { DELEGATE_LABEL, ROLE_LABEL } from "./labels";

const MODES: Record<string, string> = { open: "신청 받고 승인", invite: "초대 코드로만", closed: "받지 않음" };
const roleOf = (v: unknown) => ((ROLES as readonly unknown[]).includes(v) ? ROLE_LABEL[v as Role] : "?");
const keysOf = (v: unknown) => (Array.isArray(v) ? v.filter((k): k is DelegateKey => (DELEGATE_KEYS as readonly unknown[]).includes(k)).map((k) => DELEGATE_LABEL[k]) : []);
const countOf = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0);
const withTarget = (what: string, target: string | null) => (target ? `${what} · ${target}` : what);

export const AUDIT_TEXT = {
  title: "관리 기록",
  empty: "아직 기록이 없어요",
  gone: "나간 멤버",
  /** 사람이 아니라 홈이 스스로 한 일(날마다 하는 정리 — B14) */
  system: "홈이 스스로",
  hint: `누가 언제 무엇을 바꿨는지 남아요(최근 ${AUDIT_SHOW}개). 주인만 봐요. 고치거나 지울 수 없고, 코드 · 비밀번호는 남지 않아요.`,
  /** 한 줄의 "무엇을" */
  what(action: string, target: string | null, meta: Record<string, unknown>): string {
    switch (action) {
      case "owner.setup":
        return withTarget("주인 계정 만들기", target);
      case "join.approve":
        return `${withTarget("가입 승인", target)} → ${roleOf(meta.to)}`;
      case "join.reject":
        return withTarget("가입 거절", target);
      case "member.role":
        return `${withTarget("역할 바꾸기", target)} (${roleOf(meta.from)} → ${roleOf(meta.to)})`;
      case "member.kick":
        return withTarget("내보내기", target);
      case "member.leave":
        return "탈퇴";
      case "reset.create":
        return withTarget("다시 정하기 코드 만들기", target);
      case "invite.create":
        return withTarget("초대 코드 만들기", target);
      case "invite.delete":
        return withTarget("초대 코드 지우기", target);
      case "delegate.set": {
        const on = keysOf(meta.on);
        const off = keysOf(meta.off);
        return ["맡기기 바꾸기", on.length ? `켬: ${on.join(", ")}` : "", off.length ? `끔: ${off.join(", ")}` : ""].filter(Boolean).join(" · ");
      }
      case "join.config": {
        const mode = typeof meta.mode === "string" ? MODES[meta.mode] : undefined;
        return mode ? `가입 방식 바꾸기 · 가입 받기: ${mode}` : "가입 방식 바꾸기";
      }
      case "board.create":
        return withTarget("게시판 만들기", target);
      case "board.perm":
        return withTarget("게시판 권한 바꾸기", target);
      case "board.delete":
        return withTarget("게시판 지우기", target);
      case "board.restore":
        return withTarget("게시판 되살리기", target);
      case "post.remove":
        return `남의 글 지우기 · ${countOf(meta.count)}개`;
      case "comment.remove":
        return `남의 댓글 지우기 · ${countOf(meta.count)}개`;
      case "memo.remove":
        return `남의 메모 지우기 · ${countOf(meta.count)}개`;
      case "trash.purge":
        return `영구 삭제 · ${countOf(meta.count)}개`;
      case "trash.empty":
        return `휴지통 비우기 · ${countOf(meta.count)}개`;
      case "guest.show": {
        const onOff = (v: unknown) => (v === true ? "켬" : "끔");
        const parts = [typeof meta.dday === "boolean" ? `디데이 ${onOff(meta.dday)}` : "", typeof meta.calendar === "boolean" ? `일정 ${onOff(meta.calendar)}` : ""].filter(Boolean);
        return parts.length ? `손님에게 보이기 · ${parts.join(" · ")}` : "손님에게 보이기";
      }
      case "daily.fail":
        return `날마다 하는 정리 · 실패한 일 ${Array.isArray(meta.steps) ? meta.steps.length : 0}가지(연결 점검에서 봐요)`;
      case "home.search":
        return meta.open === true ? "검색 로봇 · 들어와도 돼요로 바꿈" : "검색 로봇 · 막음으로 바꿈";
      case "backup.import":
        return meta.mode === "replace" ? "백업 가져오기 · 지금 홈을 바꾸기" : "백업 가져오기 · 지금 홈에 더하기";
      case "backup.restore":
        return "자동 백업으로 되돌리기";
      case "world.use":
        return meta.on === true ? "세계형 쓰기 켜기" : "세계형 쓰기 끄기";
      case "world.create":
        return withTarget("세계 만들기", target);
      case "world.delete":
        return withTarget("세계 지우기", target);
      case "world.restore":
        return withTarget("세계 되살리기", target);
      case "world.gm":
        return typeof meta.to === "string" ? `${withTarget("세계의 새 GM 정하기", target)} → ${meta.to}` : withTarget("세계의 새 GM 정하기", target);
      case "world.nogm":
        return withTarget("GM이 없어진 세계 · 새 GM을 정해 주세요", target);
      default:
        return "그 밖의 일";
    }
  },
};
