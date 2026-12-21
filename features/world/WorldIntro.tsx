"use client";

/**
 * 세계 소개 칸(시안 10-5 · 10-6 오른쪽) — 그 세계의 색 · 글꼴 · 모서리로 그려요.
 * 탭: 소개(+ 입장 주의사항) · 내 캐릭터(신청했거나 참여 중이거나 GM 쪽) · 참여자 · 정보 · GM(GM 쪽만). 아래 줄: 들어가기 · 구경하기 · 읽기(EnterFoot) · 참여하기(JoinFoot).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useQueryParam, replaceQuery } from "@/components/common/list/useListQuery";
import { Icon } from "@/components/icons/Icon";
import { AskDialog, type AskSpec } from "@/features/admin/members/AskDialog";
import type { Viewer } from "@/lib/auth/types";
import type { BoardView } from "@/lib/config/keys";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { useDocTitle } from "@/lib/shell/title";
import { gmSide } from "@/lib/world/can";
import { w_get, w_invite_decline } from "@/lib/world/data";
import { colorsOf } from "@/lib/world/design";
import { WORLD_PER } from "@/lib/world/limits";
import { PALETTE_NAME, SPEC_NAME, STATUS_NAME, STYLE_NAME, WT } from "@/lib/world/text";
import type { WorldCard, WorldDetail } from "@/lib/world/types";
import { canWatch, enterAct, joinActs, notesOf, tagsOf, type ListTab } from "@/lib/world/view";
import { CT } from "@/lib/world/textChar";
import { EnterFoot } from "./EnterFoot";
import { GmTab } from "./GmTab";
import { JoinFoot } from "./JoinFoot";
import { MineTab } from "./MineTab";
import { HeroPic, IntroPic } from "./Pics";
import { Tags } from "./Tags";
import { themedStyle } from "./themed";
import { useAct } from "./useAct";
import styles from "./world.module.css";

const TABS = ["intro", "mine", "people", "info", "gm"] as const;
type Tab = (typeof TABS)[number];

type Props = { card: WorldCard; viewer: Viewer; view: BoardView; boardId: string; onClose: () => void; onMoved: (tab: ListTab) => void };

export function WorldIntro({ card, viewer, view, boardId, onClose, onMoved }: Props) {
  const q = useDoor("w_get", [card.id], () => w_get(card.id), true, true);
  const d = q.data?.ok ? q.data.data : null;
  const w = d ?? card; // 카드에 있는 것은 먼저 그리고, 나머지는 받은 뒤에
  useDocTitle(w.name);
  const isGm = gmSide(w.seat);
  const raw = useQueryParam("it");
  // 준비 중인 내 세계는 GM 탭부터(시안 pick)
  const first: Tab = isGm && w.status === "prep" ? "gm" : "intro";
  // 내 캐릭터 탭: 캐릭터가 하나라도 있거나 · GM 쪽(준비 중에는 아직 못 만들어요)
  const hasMine = !!d && (d.mine.length > 0 || (isGm && d.status !== "prep"));
  const shown = TABS.filter((t) => (t === "gm" ? isGm : t === "mine" ? hasMine : true));
  const tab: Tab = (shown as readonly string[]).includes(raw) ? (raw as Tab) : first;
  const acts = d ? joinActs(viewer, d, view) : null;
  const waiting = d?.gm_side?.waiting.length ?? 0;
  const notes = notesOf(viewer, w, view);
  const enter = d ? enterAct(viewer, d, view) : null;
  const joins = !!d && !!acts && !acts.more && acts.make.result !== "hidden";
  // 상태를 바꿔도 보던 GM 탭에 그대로 있어요(준비 중일 때만 GM 탭이 처음 탭이라, 안 적으면 소개로 튀어요)
  const moved = (to: ListTab) => {
    replaceQuery({ it: "gm" });
    onMoved(to);
  };

  return (
    <section className={`${styles.intro} ${styles.themed}`} style={themedStyle(w.design)} aria-label={WT.intro} data-testid="world-intro">
      <header className={styles.introHead}>
        <h2>{w.name}</h2>
        <button type="button" className={styles.x} aria-label={WT.closeIntro} onClick={onClose}>
          <Icon name="close" size={18} />
        </button>
      </header>
      <div className={styles.introBody}>
        <HeroPic w={w} />
        <Tags tags={tagsOf(viewer, w, view)} />
        {w.one ? <p className={styles.oneBig}>{w.one}</p> : null}
        <p className={styles.meta}>{WT.meta(w.gm, w.n, w.max)}</p>
        <div className={styles.tabs} role="group" aria-label={WT.intro}>
          {shown.map((t) => (
            <button key={t} type="button" aria-pressed={t === tab} onClick={() => replaceQuery({ it: t })} data-testid={`intro-tab-${t}`}>
              {t === "mine" ? CT.mineTab : WT.itabs[t]}
              {t === "people" && d ? ` ${d.faces.length}` : ""}
              {t === "gm" && waiting ? CT.gmTab(waiting) : ""}
            </button>
          ))}
        </div>
        {d ? (
          <>
            {tab === "intro" ? <IntroTab d={d} /> : null}
            {tab === "mine" && acts ? <MineTab d={d} acts={acts} boardId={boardId} worldOnly={viewer.role === "world_only"} onLeft={onClose} /> : null}
            {tab === "people" ? <PeopleTab d={d} closed={!d.seat && !canWatch(viewer, d, view)} /> : null}
            {tab === "info" ? <InfoTab d={d} /> : null}
            {tab === "gm" ? <GmTab d={d} viewer={viewer} view={view} boardId={boardId} onMoved={moved} /> : null}
          </>
        ) : null}
      </div>
      {notes.length || enter || joins ? (
        <footer className={styles.introFoot}>
          {notes.map((n) => (
            <p key={n.t} data-warn={n.warn ? "1" : undefined}>
              {n.t}
            </p>
          ))}
          {d && acts ? <JoinFoot d={d} acts={acts} boardId={boardId} /> : null}
          {d && enter ? <EnterFoot d={d} act={enter} boardId={boardId} solid={!enter.watch || !joins} /> : null}
          {w.seat === "invited" && d && !d.mine.length ? <Decline w={w} onDone={onClose} /> : null}
        </footer>
      ) : null}
    </section>
  );
}

/** 초대 거절(본인) — 수락은 캐릭터를 만드는 [수락하고 참여하기](JoinFoot)예요. 거절하면 이 세계를 못 보게 될 수 있어서 소개를 닫아요 */
function Decline({ w, onDone }: { w: WorldCard; onDone: () => void }) {
  const act = useAct();
  const [ask, setAsk] = useState<AskSpec | null>(null);
  const run = async () => {
    if (await act(() => w_invite_decline(w.id), WT.declined)) onDone();
    return true;
  };
  return (
    <>
      <Button onClick={() => setAsk({ title: WT.declineAsk(w.name), body: <p>{WT.declineBody}</p>, ok: WT.decline, danger: true, testId: "invite-decline-ask", run })} data-testid="invite-decline">
        {WT.decline}
      </Button>
      <AskDialog spec={ask} onClose={() => setAsk(null)} />
    </>
  );
}

function IntroTab({ d }: { d: WorldDetail }) {
  return (
    <div className={styles.sec}>
      <IntroPic name={d.name} img={d.intro_pic} fit={d.intro_fit} />
      <p className={styles.body}>{d.intro || WT.noIntro}</p>
      {d.notice_on && d.notice ? (
        <>
          <h3>
            {WT.notice} <small>{WT.noticeSub}</small>
          </h3>
          <p className={`${styles.body} ${styles.notice}`}>{d.notice}</p>
        </>
      ) : null}
    </div>
  );
}

function PeopleTab({ d, closed }: { d: WorldDetail; closed: boolean }) {
  const narrow = useNarrow();
  const per = narrow ? WORLD_PER.peopleMobile : WORLD_PER.peoplePc;
  const [at, setAt] = useState(1);
  const pages = Math.max(1, Math.ceil(d.faces.length / per));
  const page = Math.min(at, pages);
  return (
    <div className={styles.sec}>
      <ul className={styles.people}>
        {d.faces.slice((page - 1) * per, page * per).map((f, i) => (
          <li key={`${page}-${i}`}>
            <b>{f.nickname}</b>
            {f.seat !== "in" || f.me ? <span className={styles.mark}>{f.seat === "gm" ? WT.tag.gm : f.seat === "cogm" ? WT.tag.cogm : WT.meMark}</span> : null}
            <span>{f.names?.length ? CT.names(f.names) : f.chars ? WT.chars(f.chars) : f.seat === "in" ? CT.noChar : WT.runsIt}</span>
          </li>
        ))}
      </ul>
      <Pager page={page} pages={pages} onGo={setAt} />
      {closed ? <p className={styles.small}>{WT.peopleNote}</p> : null}
    </div>
  );
}

function InfoTab({ d }: { d: WorldDetail }) {
  const I = WT.info;
  const g = d.gm_side;
  const c = colorsOf(d.design);
  const rows: [string, string][] = [
    [I.status, STATUS_NAME[d.status] + WT.statusMore[d.status]],
    [I.gm, WT.gmLine(d.gm, d.faces.filter((f) => f.seat === "cogm").map((f) => f.nickname))],
    [I.join, WT.joinLine(d.join, d.approve === "need")],
    [I.people, WT.peopleLine(d.n, d.max)],
    [I.per, WT.perLine(d.per_char)],
    [I.watch, SPEC_NAME[d.spec]],
    [I.notice, WT.noticeLine(d.notice_on)],
    [I.credit, [d.origin_credit, d.credit].filter(Boolean).join(" · ") || WT.set.empty],
  ];
  if (g) {
    rows.push([I.copy, WT.copyLine(g.allow_copy)], [I.re, WT.reLine(g.allow_reexport)]);
    if (g.no_export) rows.push([I.noExport, WT.noExportLine]);
  }
  return (
    <dl className={styles.kv}>
      {rows.map(([l, v]) => (
        <div key={l}>
          <dt>{l}</dt>
          <dd>{v}</dd>
        </div>
      ))}
      <div>
        <dt>{I.design}</dt>
        <dd>
          {STYLE_NAME[d.design.style]} · {d.design.cust ? WT.set.field.cust : PALETTE_NAME[d.design.pal]}
          <span className={styles.dots} aria-hidden="true">
            {[c.bg, c.sf, c.tx, c.ac].map((x, i) => (
              <i key={i} style={{ background: x }} />
            ))}
          </span>
        </dd>
      </div>
    </dl>
  );
}
