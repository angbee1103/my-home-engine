"use client";
/** 소개 칸 아래의 [들어가기] · [구경하기] · [읽기](시안 10-5 acts) — 구경은 입장 주의사항이 있으면 세계마다 한 번 읽고 들어가요(참여자는 캐릭터를 만들 때 읽었어요) */
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { ROUTES } from "@/lib/routes";
import { w_notice_ok } from "@/lib/world/data";
import type { WorldDetail } from "@/lib/world/types";
import { NoticeDialog } from "./char/NoticeDialog";
import { hasRead, markRead } from "./play/draft";

export function EnterFoot({ d, act, boardId, solid }: { d: WorldDetail; act: { label: string; watch: boolean }; boardId: string; solid: boolean }) {
  const router = useRouter();
  const [ask, setAsk] = useState(false);
  const href = ROUTES.worldPlay(boardId, d.id);
  // 로그인한 사람은 서버에(다른 기기에서도 다시 안 물어요) · 손님은 이 기기에만 남아요. 이 기기에 남아 있던 것도 읽은 것으로 쳐요
  const read = d.notice_read === true || hasRead(d.id, d.notice);
  const tone = solid ? "solid" : "plain";
  if (!act.watch || !d.notice_on || !d.notice)
    return (
      <ButtonLink href={href} tone={tone}>
        {act.label}
      </ButtonLink>
    );
  return (
    <>
      <Button tone={tone} onClick={() => (read ? router.push(href) : setAsk(true))} data-testid="world-enter">
        {act.label}
      </Button>
      {ask ? (
        <NoticeDialog
          name={d.name}
          text={d.notice}
          onStop={() => setAsk(false)}
          onGo={() => {
            if (d.notice_read === null) markRead(d.id, d.notice);
            else void w_notice_ok(d.id).catch(() => undefined); // 못 남겼으면 다음에 한 번 더 물어요
            setAsk(false);
            router.push(href);
          }}
        />
      ) : null}
    </>
  );
}
