"use client";
/**
 * 상태 칸의 상태이상 · 부활(W8-①-나 · 시안 World-Play 상태 칸 · World-Cards "몸 상태" · D11-W8-1b 3장 · 4장).
 * - 상태이상: 이름 · 겹 · 남은 길이 · 효과 · 푸는 행동은 모두가 봐요. 푸는 아이템은 내가 지금 가진 것만 이름이 나와요(가방의 답 — Y162).
 * - 부활: 세계 설정 "부활 버튼"에 따라 본인 · GM 쪽에게. 누르기 전에 한 번 물어요. 마지막 답은 서버예요(Y159 · Y160).
 */
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { ROUTES } from "@/lib/routes";
import { w_revive } from "@/lib/world/data";
import { whyText } from "@/lib/world/text";
import { AT } from "@/lib/world/textAil";
import { BT } from "@/lib/world/textBag";
import type { CharBag, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import css from "./battle.module.css";
import bagCss from "./bag.module.css";

export function AilBox({ c, bag, now }: { c: PlayChar; bag: CharBag | null; now: number }) {
  const list = c.face.ails ?? [];
  if (!list.length) return null;
  return (
    <>
      <h3 data-k="sub">{AT.title}</h3>
      <ul className={css.ails} data-testid="ails">
        {list.map((a) => {
          const cure = [...(a.act ? [a.act] : []), ...(bag?.cures?.[a.id] ?? [])];
          const left = AT.until(a.left, a.until ? BT.left("hour", Math.max(1, Math.floor((Date.parse(a.until) - now) / 1000))) : null);
          return (
            <li key={a.id} data-k="ail">
              <b>
                {a.mark ? <i aria-hidden="true">{a.mark}</i> : null}
                {AT.short(a.n, a.lv)}
              </b>
              <small>{left}</small>
              {a.d ? <p>{a.d}</p> : null}
              {a.eff ? <p>{a.eff}</p> : null}
              {cure.length ? <p>{AT.cure(cure)}</p> : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** 사망한 캐릭터 — [부활하기](본인도 누르는 세계) · [부활시키기](GM 모드) · [새 캐릭터 만들기]. 누를 것이 없으면 까닭 한 줄 */
export function ReviveBox({ v, room, c, gm, onDone }: { v: PlayView; room: PlayRoom | null; c: PlayChar; gm: boolean; onDone: () => void }) {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const T = AT.revive;
  if (c.body !== "dead" || !(c.mine || gm)) return null;
  const here = !!room && room.chars.includes(c.id) && !room.done_at && v.world.status !== "done";
  const { mode, hp, fresh } = v.revive;
  // GM 모드에서 남의 캐릭터 = 부활시키기 · 내 캐릭터는 "본인도"면 부활하기, 아니면 GM 모드로
  const how = c.mine && mode === "self" ? "self" : gm && mode !== "off" ? "gm" : null;
  const go = async () => {
    setBusy(true);
    const r = await w_revive(room!.id, c.id, how!).catch(() => null);
    setBusy(false);
    setAsk(false);
    if (!r?.ok) toast.show(whyText(r ? r.reason : undefined, T.fail));
    onDone();
  };
  return (
    <div className={css.revive} data-testid="revive">
      {how && here ? (
        <Button data-k="btn pri" tone="solid" onClick={() => setAsk(true)} data-testid="revive-open">
          {how === "self" ? T.self(hp) : T.gm(hp)}
        </Button>
      ) : (
        <p className={world.small}>{how ? T.away : T.note[mode]}</p>
      )}
      {c.mine && fresh ? (
        <ButtonLink href={ROUTES.worldChar(v.world.board, v.world.id)} data-testid="revive-new">
          {T.newChar}
        </ButtonLink>
      ) : null}
      {ask ? (
        <Dialog open onClose={() => setAsk(false)} title={T.askSelf(c.name)} testId="revive-ask">
          <p>{T.askNote(hp)}</p>
          <div className={bagCss.acts}>
            <Button data-k="btn pri" tone="solid" disabled={busy} onClick={() => void go()} data-testid="revive-go">
              {T.go}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(false)}>
              {T.stop}
            </Button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
