"use client";
/** 소개 칸의 GM 탭(시안 10-5 tGm) — 진행 상태 · 캐릭터 승인 · 초대하기 · 세계 설정으로 가기. 파일은 그 묶음이 더해요 */
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import { ROUTES } from "@/lib/routes";
import { worldCan } from "@/lib/world/can";
import { WT, whyText } from "@/lib/world/text";
import type { WorldDetail } from "@/lib/world/types";
import type { ListTab } from "@/lib/world/view";
import { Pager } from "@/components/common/list/Pager";
import { CHAR_PER } from "@/lib/world/limits";
import { UT } from "@/lib/world/textBond";
import { LT } from "@/lib/world/textList";
import { BE } from "@/lib/world/textBlocks";
import { PE } from "@/lib/world/textPlaceEdit";
import { CT } from "@/lib/world/textChar";
import { TL } from "@/lib/world/textTool";
import { Face } from "./char/parts";
import { useDecide } from "./char/useDecide";
import char from "./char/char.module.css";
import { InviteDialog } from "./InviteDialog";
import { StatusRow } from "./StatusRow";
import styles from "./world.module.css";

export function GmTab({ d, viewer, view, boardId, onMoved }: { d: WorldDetail; viewer: Viewer; view: BoardView; boardId: string; onMoved: (tab: ListTab) => void }) {
  const [inviting, setInviting] = useState(false);
  // 준비 중 = 보이되 막힘 + 까닭 · 완결 = 안 보임(X1-20 · 시안 10-5)
  const invite = worldCan(viewer, "world.invite", { status: d.status, seat: d.seat, spec: d.spec, join: d.join, board_view: view });
  return (
    <div className={styles.sec}>
      <h3>{WT.gmStatus}</h3>
      <StatusRow d={d} onMoved={onMoved} />
      <Waiting d={d} boardId={boardId} />
      <h3>{WT.make}</h3>
      <div className={styles.btns}>
        {invite.result === "hidden" ? null : (
          <Button onClick={() => setInviting(true)} disabled={invite.result !== "ok"} data-testid="world-invite-open">
            {WT.invite.open}
          </Button>
        )}
        <ButtonLink href={ROUTES.edit(boardId, d.id)}>{WT.openSet}</ButtonLink>
        <ButtonLink href={ROUTES.worldLists(boardId, d.id)}>{LT.open}</ButtonLink>
        <ButtonLink href={ROUTES.worldPlaces(boardId, d.id)}>{PE.open}</ButtonLink>
        <ButtonLink href={ROUTES.worldBlocks(boardId, d.id)}>{BE.open}</ButtonLink>
        <ButtonLink href={ROUTES.worldTool(boardId, d.id)}>{TL.open}</ButtonLink>
      </div>
      {invite.result === "blocked" ? <p className={styles.small}>{whyText(invite.reason, "")}</p> : null}
      <InviteDialog worldId={d.id} name={d.name} open={inviting && invite.result === "ok"} onClose={() => setInviting(false)} />
    </div>
  );
}

/** 승인을 기다리는 캐릭터(시안 10-5 tGm — 네 개씩) — 승인이 필요한 세계이거나 아직 기다리는 것이 남아 있을 때만 */
function Waiting({ d, boardId }: { d: WorldDetail; boardId: string }) {
  const decide = useDecide();
  const [at, setAt] = useState(1);
  const all = d.gm_side?.waiting ?? [];
  if (d.status === "prep" || (d.approve !== "need" && !all.length)) return null;
  const pages = Math.max(1, Math.ceil(all.length / CHAR_PER.waiting));
  const page = Math.min(at, pages);
  const done = d.status === "done";
  return (
    <>
      <h3>
        {CT.gmHead} {all.length ? all.length : ""}
      </h3>
      {all.length ? null : <p className={styles.small}>{CT.gmNone}</p>}
      <ul className={char.list}>
        {all.slice((page - 1) * CHAR_PER.waiting, page * CHAR_PER.waiting).map((c) => (
          <li key={c.id} data-testid="char-waiting">
            <Face name={c.name} pic={c.pic} small />
            <span>
              <b>{c.name}</b>
              <small>{CT.owner(c.by)}</small>
              {c.need ? <small data-testid="char-need">{UT.set.needShort}</small> : null}
            </span>
            <div className={styles.btns}>
              <ButtonLink href={ROUTES.worldChar(boardId, d.id, { char: c.id })}>{CT.see}</ButtonLink>
              <Button aria-label={CT.rejectOf(c.name)} disabled={done} onClick={() => decide.reject(c)}>
                {CT.reject}
              </Button>
              <Button tone="solid" aria-label={CT.approveOf(c.name)} disabled={done || c.need} onClick={() => decide.approve(c)}>
                {CT.approve}
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
      {decide.dialogs}
    </>
  );
}
