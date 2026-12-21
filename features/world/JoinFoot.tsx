"use client";
/** 소개 칸 아래의 참여 버튼(시안 10-5 acts) — 첫 캐릭터를 만드는 길과, 신청해 둔 것의 안내. "캐릭터 더 만들기"는 내 캐릭터 탭에 있어요 */
import { ButtonLink } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";
import { CT } from "@/lib/world/textChar";
import type { WorldDetail } from "@/lib/world/types";
import type { JoinActs } from "@/lib/world/view";

export function JoinFoot({ d, acts, boardId }: { d: WorldDetail; acts: JoinActs; boardId: string }) {
  if (d.apply === "wait" && !d.joined) return <p>{CT.waiting}</p>;
  if (d.apply === "rejected" && !d.joined) return <p data-warn="1">{CT.rejectedNote}</p>;
  // 자리가 다 찬 까닭은 위 안내에 있어서 버튼만 숨겨요(못 누르는 큰 버튼을 두지 않아요)
  if (acts.more || acts.make.result !== "ok") return null;
  return (
    <>
      {d.approve === "need" ? <p>{CT.needAppr}</p> : null}
      <ButtonLink href={ROUTES.worldChar(boardId, d.id)} tone="solid">
        {acts.label}
      </ButtonLink>
    </>
  );
}
