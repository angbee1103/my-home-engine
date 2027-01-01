"use client";
/**
 * 뽑기 카드 · 스킬 줄(W7-⑤ · 시안 World-Cards "뽑기" · D11-W7-4 2장 ④ · D11-W7-5).
 * - 보상으로 나온 뽑기 = 결과 카드 하나. 비용이 있는 뽑기 = 열린 카드에서 그 사람이 직접 눌러요(여러 번 눌러도 돼요 · 그 장소에 있는 동안).
 * - 확률표는 모두가 봐요. 천장까지 남은 수 · 가진 돈은 그 캐릭터의 주인과 GM 쪽에게만 문(w_draw_look)으로 와요(P5-pity). 지난 카드마다 묻지 않게 — 지금 누를 수 있는 카드와 막 나온 결과만 물어요.
 * - 막 나온 결과는 상자가 열리는 연출 뒤에 보여요(표에서 켠 것만 · "동작 줄이기"나 모션 끄기면 바로).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { Icon } from "@/components/icons/Icon";
import { useDoor } from "@/lib/data/useDoor";
import { useStill } from "@/lib/shell/motion";
import { w_draw, w_draw_look } from "@/lib/world/data";
import type { GachaCard, SkillCard } from "@/lib/world/flowCards";
import { GACHA } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { quoteSay } from "@/lib/world/skillSay";
import { UT } from "@/lib/world/textBond";
import { KT } from "@/lib/world/textCraft";
import type { MsgLine } from "@/lib/world/types";
import styles from "./draw.module.css";
import play from "./play.module.css";
import lines from "./lines.module.css";
import type { CardWho } from "./RunCards";
import { FitPic } from "../FitPic";
import { useMake } from "./SysParts";

const T = UT.draw;
/** 이만큼 안에 적힌 줄이면 "막 나온 것" — 방을 새로 열거나 지난 글을 볼 때는 연출이 안 떠요 */
const NEW_MS = 6_000;
const OPEN_MS = 1_300;

type Row = { key: string; l: string; v: string; k?: string; hi?: boolean };
/** 줄 목록 — GACHA.per줄씩 쪽으로 */
function Rows({ rows, testId, label }: { rows: readonly Row[]; testId: string; label: string }) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / GACHA.per));
  const p = Math.min(page, pages);
  return (
    <>
      <ul className={styles.rows} aria-label={label} data-testid={testId}>
        {rows.slice((p - 1) * GACHA.per, p * GACHA.per).map((r) => (
          <li key={r.key} data-hi={r.hi ? "1" : undefined}>
            <span>
              {r.k ? <i className={styles.dot} data-rar={r.k} aria-hidden="true" /> : null}
              {r.l}
            </span>
            <b>{r.v}</b>
          </li>
        ))}
      </ul>
      <Pager page={p} pages={pages} onGo={setPage} />
    </>
  );
}

export function DrawCardView({ c, l, who, can, onDone }: { c: GachaCard; l: MsgLine; who: CardWho; can: boolean; onDone: () => void }) {
  const still = useStill();
  const [isNew] = useState(() => Date.now() - Date.parse(l.at) < NEW_MS);
  const [opened, setOpened] = useState(false);
  const [table, setTable] = useState(false);
  const open = c.st === "open";
  const opening = !open && c.fx && isNew && !still && !opened;
  useEffect(() => {
    if (!opening) return;
    const t = setTimeout(() => setOpened(true), OPEN_MS);
    return () => clearTimeout(t);
  }, [opening]);
  const act = useMake(onDone);
  const here = who.place === c.place;
  const live = open && here && who.draws.split(",").includes(l.id);
  const mine = who.mine.filter((m) => c.who.some((w) => w.id === m.id));
  const ask = can && (mine.length > 0 || who.gm) && (open ? live : isNew && !!c.sure);
  const q = useDoor("w_draw_look", [who.at, l.id], () => w_draw_look(who.at, l.id), ask && !who.draw, true);
  const all = who.draw && open && live ? who.draw.look(l.id) : ask && q.data?.ok ? q.data.data.rows : [];
  const mineRows = all.filter((r) => r.mine);
  // GM 쪽이 보는 남의 몫 — 사람이 많아도 한 줄씩만
  const theirs: Row[] = all.filter((r) => !r.mine).map((r) => ({ key: r.id, l: r.n, v: [r.left !== null ? T.leftShort(r.left) : "", open ? r.have : ""].filter(Boolean).join(" · ") })).filter((r) => r.v);
  const one = c.rows.length === 1 && c.rows[0]!.t === 1 ? c.rows[0]! : null;
  const best = c.rows.reduce<GachaCard["rows"][number] | null>((a, r) => (!a || rank(r.k) > rank(a.k) ? r : a), null);
  const sure = c.sure ? T.sure(c.sure.n, c.sure.r) : "";
  const rates: Row[] = c.rates.map((r, i) => ({ key: String(i), l: T.row(r.n, r.c, r.r), v: T.p(r.p), k: r.k, hi: !!one && one.n === r.n && one.c === r.c }));
  const got: Row[] = c.rows.map((r, i) => ({ key: String(i), l: r.t > 1 || c.n > GACHA.merge ? T.row(r.n, r.c, r.r) : T.nth(i + 1), v: r.t > 1 || c.n > GACHA.merge ? T.times(r.t) : T.row(r.n, r.c, r.r), k: r.k, hi: rank(r.k) > 0 }));
  return (
    <div className={lines.rcard} data-k="rcard" data-st={live && can ? "wait" : "done"} data-draw={c.st} data-testid="draw-card" aria-busy={opening || undefined}>
      <div className={lines.rhead}>
        <Icon name="inbox" size={18} />
        <b>{T.head(c.name, c.n)}</b>
        {!open && !opening && best?.r ? (
          <em className={styles.tag} data-testid="draw-best">
            <i className={styles.dot} data-rar={best.k} aria-hidden="true" />
            {best.r}
          </em>
        ) : null}
      </div>
      {opening ? (
        <div className={styles.box} role="status" data-testid="draw-opening">
          <Box />
          <span>{T.opening}</span>
        </div>
      ) : (
        <>
          {one ? (
            <p className={styles.lead} data-testid="draw-got">
              {T.got(one.n, one.c)}
            </p>
          ) : got.length ? (
            <Rows rows={got} testId="draw-rows" label={T.page} />
          ) : null}
          {open ? (
            <>
              <p className={lines.rmu}>{T.whoCan(c.who.map((w) => w.n))}</p>
              <p className={styles.lead}>{T.cost(c.cost, c.n)}</p>
            </>
          ) : (
            <p className={lines.rmu}>{T.who(c.who.map((w) => w.n).join(" · "))}</p>
          )}
          {/* 내 몫(그 사람과 GM 쪽에게만) — 천장까지 남은 수 · 가진 것 · 못 뽑는 까닭 */}
          {mineRows.map((r) => {
            const many = mineRows.length > 1;
            const left = r.left !== null && sure ? T.left(r.left, sure) : "";
            return (
              <div key={r.id} className={styles.me} data-testid="draw-me">
                {left ? <p className={lines.rmu} data-testid="draw-left">{many ? T.leftOf(r.n, left) : left}</p> : null}
                {open && r.have ? <p className={lines.rmu}>{many ? T.leftOf(r.n, T.have(r.have)) : T.have(r.have)}</p> : null}
                {open ? (
                  <div className={lines.racts}>
                    <Button data-k="btn pri" tone="solid" disabled={act.busy || r.why !== null} onClick={() => (who.draw ? who.draw.go(l.id, r.id) : void act.run(() => w_draw(who.at, r.id, l.id), (x) => x.res?.text ?? T.done(c.name)))} data-testid="draw-go">
                      {many ? T.goAs(r.n) : T.go}
                    </Button>
                    {r.why ? <span className={lines.rmu}>{whyText(r.why, KT.actFail)}</span> : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          {theirs.length ? (
            <div className={styles.me}>
              <p className={lines.rmu}>{T.others}</p>
              <Rows rows={theirs} testId="draw-theirs" label={T.others} />
            </div>
          ) : null}
          {open && !live ? <p className={lines.rmu}>{here ? T.old : T.away}</p> : null}
          {sure && !all.some((r) => r.left !== null && r.mine) ? <p className={lines.rmu}>{sure}</p> : null}
          {rates.length ? (
            <>
              <div className={lines.racts}>
                <Button data-k="btn" aria-expanded={table} onClick={() => setTable((x) => !x)} data-testid="draw-rates-btn">
                  {table ? T.ratesHide : T.ratesShow}
                </Button>
              </div>
              {table ? <Rows rows={rates} testId="draw-rates" label={T.rates} /> : null}
            </>
          ) : null}
        </>
      )}
    </div>
  );
}
const RANK = ["gray", "green", "blue", "purple", "gold"];
const rank = (k: string): number => RANK.indexOf(k);

/** 상자 — 그린 그림(뚜껑이 들썩이다가 열려요) */
function Box() {
  return (
    <svg className={styles.chest} viewBox="0 0 64 56" width="64" height="56" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 26h48v24H8z" fill="var(--w-sf)" />
      <path d="M28 26v10h8V26" />
      <g className={styles.lid}>
        <path d="M8 26l5-12h38l5 12z" fill="var(--w-sf)" />
      </g>
      <g className={styles.rays}>
        <path d="M32 8V1M18 11l-4-6M46 11l4-6" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** 스킬을 쓴 줄 — 그림(주인이 넣어 둔 스킬만) → 세계의 대사 → "대사" → 설명 → 바뀐 것. 비어 있는 것은 안 그려요(확정 2026-12-24) */
export function SkillLineView({ c, text }: { c: SkillCard; text: string }) {
  return (
    <div className={styles.skill} data-k="skill" data-testid="skill-line">
      {c.pic ? <FitPic file={c.pic} fit={c.fit} max={220} alt={UT.picAlt(c.name)} className={styles.skillPic} /> : null}
      {c.head ? (
        <>
          <p className={play.sys} data-k="sys" data-testid="skill-head">
            {c.head}
          </p>
          {c.say ? (
            <p className={styles.say} data-testid="skill-say-line">
              {quoteSay(c.say)}
            </p>
          ) : null}
          {c.desc ? (
            <p className={styles.desc} data-testid="skill-desc-line">
              {c.desc}
            </p>
          ) : null}
          {c.fx.length ? (
            <div data-testid="skill-fx">
              {c.fx.map((t, i) => (
                <p key={i} className={play.sys} data-k="sys">
                  {t}
                </p>
              ))}
            </div>
          ) : null}
        </>
      ) : (
        <p className={play.sys} data-k="sys">
          {text}
        </p>
      )}
    </div>
  );
}
