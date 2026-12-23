"use client";

/**
 * 제어판 › 멤버 › [세계형] 탭(시안 12-5) — 주인 · "세계형 홈 설정"을 맡은 공동 작성자.
 * - 세계형 쓰기(끄기는 묻고 나서) · 세계를 만들 수 있는 사람 · 새 세계의 처음 글꼴: 고르면 바로 걸려요.
 * - 〈이 홈의 세계〉는 주인만: 이름 · GM · 상태뿐(D6a 15장 ①). 세계 닫기 · GM이 없는 세계의 새 GM 정하기.
 * - 세계 전용 멤버를 [홈 멤버로 올리기]는 "멤버 관리"까지 맡아야 보여요(world.promote — D2 3-3).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { Card, Row, Segs, Toggle } from "@/features/admin/home/parts";
import home from "@/features/admin/home/home.module.css";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import { isOk } from "@/lib/auth/can";
import { list_boards, member_list, member_role } from "@/lib/data";
import { toViewer, useCan, useDoor, useViewer } from "@/lib/data/useDoor";
import { worldCan } from "@/lib/world/can";
import { w_home_set, w_owner_close, w_owner_list, w_owner_set_gm } from "@/lib/world/data";
import { WORLD_FONTS, WORLD_MAKERS } from "@/lib/world/keys";
import { WORLD_FIND } from "@/lib/world/limits";
import { FONT_NAME, MAKERS_NAME, STATUS_NAME, WT } from "@/lib/world/text";
import type { OwnerWorld } from "@/lib/world/types";
import { PickMemberDialog } from "../PickMemberDialog";
import { useAct } from "../useAct";
import { useWorldHome } from "../useWorldHome";
import styles from "../world.module.css";
import { LiveCard } from "./LiveCard";
import { WakeCard } from "./WakeCard";
import adm from "./admin.module.css";

const A = WT.admin;

export function WorldTab() {
  const act = useAct();
  const h = useWorldHome();
  const viewer = useViewer();
  const me = toViewer(viewer.data?.ok ? viewer.data.data : undefined);
  const boards = useDoor("list_boards", [], list_boards);
  const may = useCan();
  const [ask, setAsk] = useState<AskSpec | null>(null);
  if (!h) return null;
  const names = boards.data?.ok ? boards.data.data.filter((b) => b.kind === "world").map((b) => b.name) : [];
  const use = (on: boolean) => {
    if (on) return void act(() => w_home_set({ on: true }), A.turnedOn);
    setAsk({ title: A.offTitle, body: <p>{A.offBody(names)}</p>, ok: A.offOk, danger: true, testId: "world-off-ask", run: async () => (await act(() => w_home_set({ on: false }), A.turnedOff), true) });
  };
  const off = () => !h.on;
  return (
    <div className={home.g2} data-testid="world-tab">
      <Card title={A.card}>
        <Toggle on={h.on} onChange={use} label={A.use} sub={A.useSub} testId="world-use" />
        <Row label={A.makers} hint={h.on ? undefined : A.offWhy}>
          <Segs label={A.makers} items={WORLD_MAKERS.map((m) => [m, MAKERS_NAME[m]])} value={h.makers} disabled={off} onPick={(makers) => (makers === h.makers ? undefined : void act(() => w_home_set({ makers }), A.saved))} testId="world-makers" />
        </Row>
        <Row label={A.font} hint={A.fontSub}>
          <Segs label={A.font} items={WORLD_FONTS.map((f) => [f, FONT_NAME[f]])} value={h.font} disabled={off} onPick={(font) => (font === h.font ? undefined : void act(() => w_home_set({ font }), A.saved))} testId="world-font" />
        </Row>
      </Card>
      {h.on && worldCan(me, "world.owner", null).result === "ok" ? <OwnerWorlds onAsk={setAsk} /> : null}
      {h.on ? <LiveCard /> : null}
      {h.on ? <WakeCard /> : null}
      {h.on && isOk(may("world.promote")) ? <WorldOnlyMembers onAsk={setAsk} /> : null}
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </div>
  );
}

function WorldOnlyMembers({ onAsk }: { onAsk: (a: AskSpec) => void }) {
  const act = useAct();
  const q = useDoor("member_list", [], member_list);
  const [at, setAt] = useState(1);
  const all = (q.data?.ok ? q.data.data : []).filter((m) => m.role === "world_only");
  const pages = Math.max(1, Math.ceil(all.length / WORLD_FIND.ownerPer));
  const page = Math.min(at, pages);
  return (
    <Card title={A.wo} testId="world-only-members">
      <p className={home.hint}>{A.woHint}</p>
      <ul className={adm.list}>
        {all.slice((page - 1) * WORLD_FIND.ownerPer, page * WORLD_FIND.ownerPer).map((m) => (
          <li key={m.id}>
            <span>
              <b>{m.nickname}</b>
            </span>
            <Button aria-label={`${m.nickname} ${A.woUp}`} onClick={() => onAsk({ title: A.woAsk(m.nickname), body: <p>{A.woBody}</p>, ok: A.woUp, testId: "world-promote", run: async () => (await act(() => member_role(m.id, "member"), A.woDone(m.nickname)), true) })}>
              {A.woUp}
            </Button>
          </li>
        ))}
      </ul>
      {q.data && !all.length ? <p className={styles.small}>{A.woEmpty}</p> : null}
      <Pager page={page} pages={pages} onGo={setAt} />
    </Card>
  );
}

function OwnerWorlds({ onAsk }: { onAsk: (a: AskSpec) => void }) {
  const act = useAct();
  const q = useDoor("w_owner_list", [], w_owner_list, true, true);
  const [at, setAt] = useState(1);
  const [pick, setPick] = useState<OwnerWorld | null>(null);
  const all = q.data?.ok ? q.data.data : [];
  const pages = Math.max(1, Math.ceil(all.length / WORLD_FIND.ownerPer));
  const page = Math.min(at, pages);
  return (
    <Card title={A.worlds} testId="owner-worlds">
      <p className={home.hint}>{A.worldsHint}</p>
      <ul className={adm.list}>
        {all.slice((page - 1) * WORLD_FIND.ownerPer, page * WORLD_FIND.ownerPer).map((w) => (
          <li key={w.id}>
            <span>
              <b>{w.name}</b>
              <small>
                {w.gm ? `GM ${w.gm}` : A.noGm} · {STATUS_NAME[w.status]}
              </small>
            </span>
            {w.gm ? null : <Button onClick={() => setPick(w)}>{A.setGm}</Button>}
            <Button
              tone="danger"
              aria-label={`${w.name} ${A.closeWorld}`}
              onClick={() => onAsk({ title: A.closeTitle(w.name), body: <p>{A.closeBody}</p>, ok: A.closeWorld, danger: true, testId: "owner-close", run: async () => (await act(() => w_owner_close(w.id), A.closed(w.name)), true) })}
            >
              {A.closeWorld}
            </Button>
          </li>
        ))}
      </ul>
      {q.data && !all.length ? <p className={styles.small}>{A.worldsEmpty}</p> : null}
      <Pager page={page} pages={pages} onGo={setAt} />
      <PickMemberDialog worldId={pick?.id ?? null} title={A.setGmTitle} onClose={() => setPick(null)} onPick={(m) => act(() => w_owner_set_gm(pick!.id, m.id), A.setGmDone(m.nickname))} />
    </Card>
  );
}
