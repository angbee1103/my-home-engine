"use client";
/**
 * 시스템 탭의 "퀘스트"(W6-② · 시안 10-15/16 `sxQuestV`) — PC는 왼쪽 칸의 셋째 탭 · 폰은 아래 넷째 탭.
 * - 맨 위에서 누구의 퀘스트인지 골라요(내 캐릭터 · GM 모드면 이 방의 캐릭터 모두를 보기만).
 * - 진행 중 / 완료 / 초대 탭 · 쪽 넘기기 · 진행도 막대 · [초대하기] · [포기] → 한 번 더 물어봐요.
 * - 완료는 주는 곳에서 — 블록이 준 퀘스트는 여기서도 [완료하기]가 눌려요(D11-W6-2 2장 ②).
 */
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { firstShown } from "@/lib/world/bagView";
import { w_quest_answer, w_quest_done, w_quest_invite, w_quest_quit, w_quests } from "@/lib/world/data";
import { QUEST } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { QT } from "@/lib/world/textQuest";
import type { PlayRoom, PlayView, QuestFace, QuestsView } from "@/lib/world/types";
import world from "../world.module.css";
import { useGmOn } from "./gmMode";
import play from "./play.module.css";
import { QuestItem, useQuestAct } from "./QuestParts";
import styles from "./quest.module.css";

const T = QT.pane;
type Tab = "doing" | "done" | "inv";
type Props = { v: PlayView; room: PlayRoom | null; /** 새로 받을 때(대화 아닌 줄이 오면 바뀌어요) */ tick: string; /** 대화방의 줄을 새로 */ onDone: () => void };

export function QuestPane({ v, room, tick, onDone }: Props) {
  const gmOn = useGmOn(v.gm);
  const mine = v.chars.filter((c) => c.mine && !c.gone);
  const list = gmOn ? [...mine, ...v.chars.filter((c) => !c.mine && !c.gone && room?.chars.includes(c.id))] : mine;
  const [at, setAt] = useState("");
  const first = firstShown(v, room);
  const c = list.find((x) => x.id === at) ?? list.find((x) => x.id === first?.id) ?? list[0];
  const q = useDoor("w_quests", [c?.id ?? "", room?.id ?? null], () => w_quests(c!.id, room?.id ?? null), !!c, true);
  const { refetch } = q;
  const seen = useRef(tick);
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    void refetch();
  }, [tick, refetch]);
  const got: QuestsView | null = q.data?.ok ? q.data.data : null;
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="quest-pane">
      <h3 data-k="sub">{T.title}</h3>
      {list.length > 1 ? (
        <div className={play.seg} data-k="seg" role="group" aria-label={T.pick}>
          {list.map((x) => (
            <button key={x.id} type="button" aria-pressed={x.id === c?.id} onClick={() => setAt(x.id)}>
              {x.name}
            </button>
          ))}
        </div>
      ) : null}
      {!c ? (
        <p className={world.small}>{T.noChar}</p>
      ) : !got ? (
        <p className={world.small}>
          {q.isPending ? T.loading : whyText(q.data && !q.data.ok ? q.data.reason : undefined, T.fail)}{" "}
          {!q.isPending ? (
            <Button data-k="btn" onClick={() => void refetch()}>
              {T.retry}
            </Button>
          ) : null}
        </p>
      ) : (
        <Body key={got.char.id} v={v} room={room} got={got} onDone={onDone} />
      )}
    </div>
  );
}

function Body({ v, room, got, onDone }: { v: PlayView; room: PlayRoom | null; got: QuestsView; onDone: () => void }) {
  const doing = got.quests.filter((q) => q.st === "got");
  const done = got.quests.filter((q) => q.st === "done");
  const [want, setTab] = useState<Tab>("doing");
  const tab = want === "inv" && !got.invs.length ? "doing" : want;
  const [open, setOpen] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const narrow = useNarrow();
  const per = narrow ? QUEST.perMobile : QUEST.per;
  const act = useQuestAct(onDone);
  const rows = tab === "doing" ? doing : done;
  const pages = Math.max(1, Math.ceil(rows.length / per));
  const now = Math.min(page, pages);
  const go = (t: Tab) => (setTab(t), setPage(1), setOpen(null));
  const at = room?.id ?? "";
  const me = got.char.id;
  return (
    <>
      <div className={`${play.seg} ${styles.tabs}`} data-k="seg" role="group" aria-label={T.tabList}>
        {(["doing", "done", ...(got.invs.length ? (["inv"] as const) : [])] as const).map((t) => (
          <button key={t} type="button" aria-pressed={t === tab} onClick={() => go(t)} data-testid={`quest-tab-${t}`}>
            {T.tabs[t](t === "doing" ? doing.length : t === "done" ? done.length : got.invs.length)}
          </button>
        ))}
      </div>
      {!got.can ? <p className={world.small}>{T.away}</p> : null}
      {tab === "inv" ? (
        <ul className={styles.list}>
          {got.invs.map((i) => (
            <li key={i.id} className={styles.it} data-k="qit" data-ready="1" data-testid="quest-inv">
              <b>{i.n}</b>
              <small>{T.invFrom(i.from)}</small>
              {i.d ? <p>{i.d}</p> : null}
              <small>
                {T.rew} — {i.rew.length ? i.rew.join(" · ") : T.rewNone}
              </small>
              <p className={styles.why}>{T.invBody}</p>
              <div className={styles.acts}>
                <Button data-k="btn pri" tone="solid" disabled={act.busy || !got.can} onClick={() => void act.run(() => w_quest_answer(at, me, i.id, true), T.yesDone)} data-testid="quest-inv-yes">
                  {T.yes}
                </Button>
                <Button data-k="btn" disabled={act.busy || !got.can} onClick={() => void act.run(() => w_quest_answer(at, me, i.id, false), T.noDone)} data-testid="quest-inv-no">
                  {T.no}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : rows.length ? (
        <>
          <ul className={styles.list} data-testid="quest-list">
            {rows.slice((now - 1) * per, now * per).map((q) => (
              <QuestItem key={q.id} q={q} open={open === q.id} onOpen={() => setOpen(open === q.id ? null : q.id)}>
                <Detail v={v} room={room} me={me} q={q} can={got.can} act={act} />
              </QuestItem>
            ))}
          </ul>
          <Pager page={now} pages={pages} onGo={setPage} />
        </>
      ) : (
        <p className={world.small}>{tab === "done" ? T.noneDone : T.none}</p>
      )}
      {tab === "doing" ? <p className={world.small}>{T.foot}</p> : null}
    </>
  );
}

/** 펼친 칸의 아래 — 주는 곳 · 반복 · 초대 · 포기 */
function Detail({ v, room, me, q, can, act }: { v: PlayView; room: PlayRoom | null; me: string; q: QuestFace; can: boolean; act: ReturnType<typeof useQuestAct> }) {
  const [sel, setSel] = useState<string[]>([]);
  const [ask, setAsk] = useState(false);
  const at = room?.id ?? "";
  const mates = q.canInvite && can ? v.chars.filter((c) => c.id !== me && !c.gone && c.body !== "dead" && room?.chars.includes(c.id) && !q.wait.includes(c.name) && !q.mates.some((m) => m.id === c.id)) : [];
  const picked = sel.filter((id) => mates.some((m) => m.id === id));
  return (
    <>
      <dl className={styles.kv}>
        <div>
          <dt>{T.from}</dt>
          <dd>{q.from.n || T.fromNone}</dd>
        </div>
        <div>
          <dt>{T.rep}</dt>
          <dd>{T.repText(q.rep)}</dd>
        </div>
        {q.mates.length ? (
          <div>
            <dt>{T.mates}</dt>
            <dd data-testid="quest-mates">{q.mates.map((m) => m.n).join(" · ")}</dd>
          </div>
        ) : null}
        {q.wait.length ? (
          <div>
            <dt>{T.waitHead}</dt>
            <dd>
              {q.wait.map((n) => (
                <span key={n}>{T.waiting(n)}</span>
              ))}
            </dd>
          </div>
        ) : null}
      </dl>
      {q.mates.length ? <p className={styles.why}>{T.matesNote}</p> : null}
      {q.ready ? <p className={styles.why} data-testid="quest-ready">{q.from.k === "block" ? T.readyAt.block : T.readyAt[q.from.k](q.from.n)}</p> : null}
      {q.st !== "got" ? null : ask ? (
        <>
          <p className={styles.why}>
            {T.quitAsk}
            {q.rep.retake ? "" : ` ${T.quitNo}`}
          </p>
          <div className={styles.acts}>
            <Button data-k="btn" tone="danger" disabled={act.busy || !can} onClick={() => void act.run(() => w_quest_quit(at, me, q.id), T.quitDone).then(() => setAsk(false))} data-testid="quest-quit-go">
              {T.quitGo}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(false)}>
              {T.quitStop}
            </Button>
          </div>
        </>
      ) : (
        <>
          {mates.length ? (
            <>
              <small>{T.invWho}</small>
              <div className={play.seg} data-k="seg" role="group" aria-label={T.invWho}>
                {mates.map((m) => (
                  <button key={m.id} type="button" aria-pressed={picked.includes(m.id)} onClick={() => setSel((a) => (a.includes(m.id) ? a.filter((x) => x !== m.id) : [...a, m.id]))} data-testid="quest-mate">
                    {m.name}
                  </button>
                ))}
              </div>
            </>
          ) : null}
          <div className={styles.acts}>
            {q.here ? (
              <Button data-k="btn pri" tone="solid" disabled={act.busy || !can || !q.ready} onClick={() => void act.run(() => w_quest_done(at, me, q.id), T.finished(q.n))} data-testid="quest-done">
                {T.finish}
              </Button>
            ) : null}
            {mates.length ? (
              <Button data-k="btn" disabled={act.busy || !can || !picked.length} onClick={() => void act.run(() => w_quest_invite(at, me, q.id, picked), T.invSent(picked.length)).then((ok) => ok && setSel([]))} data-testid="quest-invite">
                {T.invGo(picked.length)}
              </Button>
            ) : null}
            <Button data-k="btn" tone="danger" disabled={act.busy || !can} onClick={() => setAsk(true)} data-testid="quest-quit">
              {T.quit}
            </Button>
          </div>
        </>
      )}
    </>
  );
}
