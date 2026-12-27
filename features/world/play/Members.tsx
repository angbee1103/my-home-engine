"use client";
/**
 * 멤버 목록(시안 10-9 "같이 노는 캐릭터") — 접었다 펴요. [이 방] / [세계 전체]로 나눠 보고 쪽을 넘겨요(사람이 많아도 길어지지 않게 · 확정 2026-12-18).
 * 한 줄: 사진(누르면 프로필 창) · 이름 · 작은 막대 · 작은 주스탯. 줄을 누르면 위의 상태가 그 캐릭터로 바뀌어요.
 * 자료는 화면이 이미 가진 것(w_play)만 써요. 페어(W8-③-가)의 신청 · 대답 · 풀기도 여기서 해요(PairBar.tsx).
 */
import { useState } from "react";
import { Pager } from "@/components/common/list/Pager";
import { Icon } from "@/components/icons/Icon";
import { membersOf } from "@/lib/world/bagView";
import { ROOM_LIMITS, WORLD_FIND } from "@/lib/world/limits";
import { barsOn } from "@/lib/world/rules";
import { BDT } from "@/lib/world/textBody";
import { PT } from "@/lib/world/textPlay";
import type { PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { FaceButton } from "../char/parts";
import world from "../world.module.css";
import { AilMarks } from "./AilMarks";
import bagCss from "./bag.module.css";
import { membersFolded, saveFolded } from "./draft";
import { useGmOn } from "./gmMode";
import css from "./members.module.css";
import { PairButtons, PairHead, pairTag } from "./PairBar";
import styles from "./play.module.css";

type Props = { reload: () => Promise<void>; v: PlayView; room: PlayRoom | null; now: string; onPick: (id: string) => void; onFace: (id: string) => void };
export function Members({ v, room, now, onPick, onFace, reload }: Props) {
  // 누구의 페어로 하나 — 위에서 보고 있는 내 캐릭터 · 남을 보고 있으면 마지막에 보던 내 캐릭터(없으면 첫 캐릭터)
  const gmOn = useGmOn(v.gm);
  const [lastMine, setLastMine] = useState(now);
  if (now !== lastMine && v.chars.some((c) => c.id === now && c.mine)) setLastMine(now);
  const mine = v.chars.filter((c) => c.mine && !c.gone && c.body !== "dead");
  const me = v.pair && !gmOn && v.world.status !== "done" ? (mine.find((c) => c.id === lastMine) ?? mine[0] ?? null) : null;
  const [open, setOpen] = useState(() => !membersFolded());
  const [pick, setWhere] = useState<"room" | "world">("room");
  const [q, setQ] = useState("");
  const [at, setAt] = useState(1);
  const where = room ? pick : "world";
  const size = { room: membersOf(v, room, "room", "").length, world: membersOf(v, room, "world", "").length };
  const list = membersOf(v, room, where, q);
  const pages = Math.max(1, Math.ceil(list.length / ROOM_LIMITS.pick));
  const page = Math.min(at, pages);
  if (!size.world) return null;
  return (
    <section className={css.box} aria-label={PT.members} data-testid="members">
      <h3 data-k="sub">
        <button
          type="button"
          className={css.fold}
          aria-expanded={open}
          onClick={() => {
            setOpen(!open);
            saveFolded(open);
          }}
          data-testid="members-fold"
        >
          {PT.members} <Icon name={open ? "chevronUp" : "chevronDown"} size={16} />
        </button>
      </h3>
      {open ? (
        <>
          {room ? (
            <div className={styles.seg} data-k="seg" role="group" aria-label={PT.members}>
              {(["room", "world"] as const).map((t) => (
                <button key={t} type="button" aria-pressed={t === where} onClick={() => (setWhere(t), setAt(1), setQ(""))} data-testid={`members-${t}`}>
                  {PT.memberTab[t]} {size[t]}
                </button>
              ))}
            </div>
          ) : null}
          {size[where] > ROOM_LIMITS.pick ? (
            <input className={`${world.input} ${css.find}`} value={q} maxLength={WORLD_FIND.q} placeholder={PT.findPh} aria-label={PT.findMember} onChange={(e) => (setQ(e.target.value), setAt(1))} />
          ) : null}
          {me ? <PairHead v={v} me={me} /> : null}
          <ul className={css.list}>
            {list.slice((page - 1) * ROOM_LIMITS.pick, page * ROOM_LIMITS.pick).map((c) => (
              <Row key={c.id} v={v} c={c} on={c.id === now} onPick={onPick} onFace={onFace} me={me && me.id !== c.id && !c.gone ? me : null} reload={reload} />
            ))}
          </ul>
          {!list.length ? <p className={world.small}>{q ? PT.findNoneMember : PT.noOne}</p> : null}
          <Pager page={page} pages={pages} onGo={setAt} />
        </>
      ) : null}
    </section>
  );
}

function Row({ v, c, on, onPick, onFace, me, reload }: { me: PlayChar | null; reload: () => Promise<void>; v: PlayView; c: PlayChar; on: boolean; onPick: (id: string) => void; onFace: (id: string) => void }) {
  const tags = [c.mine ? PT.mine : "", c.body === "mutated" && c.face.mut ? BDT.tag(c.face.mut.n) : PT.bodyTag[c.body], ...(c.face.mads ?? []).map((m) => m.n), pairTag(v, c)].filter(Boolean);
  const ails = (c.face.ails ?? []).map((a) => ({ m: a.mark, n: a.n, lv: a.lv }));
  return (
    <li className={css.row} data-k="mem" data-on={on ? "1" : undefined} data-testid="member">
      <FaceButton name={c.name} pic={c.pic} small label={PT.profileOf(c.name)} onOpen={() => onFace(c.id)} />
      <button type="button" className={css.go} aria-pressed={on} onClick={() => onPick(c.id)} data-testid="member-go">
        <span className={css.nm}>
          <b>{c.name}</b>
          {tags.length ? <small>{tags.join(" · ")}</small> : null}
          <AilMarks list={ails} />
        </span>
        {barsOn(v.rules).map((k) => {
          const val = c.face.bars[k] ?? v.rules.bars[k].start;
          return (
            <span key={k} className={css.bar} data-k="bar">
              <span>{v.rules.bars[k].n}</span>
              <span className={`${bagCss.bt} ${css.bt}`} data-k="bt" data-b={k} aria-hidden="true">
                <i style={{ width: `${val}%` }} />
              </span>
              <em>{val}</em>
            </span>
          );
        })}
        <span className={css.st}>
          {v.rules.stats.map((s) => (
            <span key={s.id}>
              {s.n} <b>{c.face.stats[s.id] ?? c.stats[s.id] ?? 0}</b>
            </span>
          ))}
        </span>
      </button>
      {me ? <PairButtons v={v} me={me} c={c} onDone={reload} /> : null}
    </li>
  );
}
