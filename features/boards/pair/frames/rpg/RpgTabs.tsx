"use client";

/**
 * RPG 정보창의 세 탭(시안 5-11 · 5-12): 프로필 · 대사 · 그림.
 * - 프로필: 흉상 · 이름 · CLASS 한 줄 · Lv.(직접 — 비우면 안 보임) · 키 · 성별 · 능력치(이름 · 수치 / 최대치 · 막대 — 최대치에 닿으면 MAX) ·
 *   특징 · 색(PC) · 참고. 능력치 · CLASS · Lv.은 RPG에만, 나머지는 같이 쓰는 캐릭터 칸이에요.
 * - 대사: 고른 캐릭터의 대사(RPG에만 — 비우면 같이 쓰는 "대사 한 줄") · PC는 다음 캐릭터의 대사도 흐리게 · 관계 한 줄.
 * - 그림: 이 틀에 넣은 그림만(흉상 · 전신 · 추가 그림과 잇지 않아요 · 수는 자유 · 0장이면 빈칸 — 고침 2026-12-03 · 누르면 원본).
 *   능력치 막대 색은 줄마다 직접(비우면 줄 차례의 시안 색 — 고침 2026-12-03).
 */

import { Icon } from "@/components/icons/Icon";
import { PAIR_FRAME_LIMITS, PAIR_LIMITS } from "@/lib/config/limits";
import { charName, type CharKey, type PairChar } from "@/lib/data/pair";
import { FRAME_RATIO2, rpgCharOf, statColor, type RpgChar, type RpgFrame, type RpgStat } from "@/lib/data/pairFrames2";
import { PAIRTAB } from "@/lib/text/pair";
import { FRAME_PIC, FULL, RPG } from "@/lib/text/pairFrames";
import { Field } from "../../edit/parts";
import { FramePic } from "../FramePic";
import { FeatRows, Relations } from "../shared";
import type { FrameCtx } from "../types";
import type { FrameEdit } from "../useFrameEdit";
import fs from "../frame.module.css";
import styles from "./rpg.module.css";

const shown = (c: PairChar) => c.name.trim() || `[캐릭터 ${c.key}]`;
const pct = (s: RpgStat) => `${Math.max(0, Math.min(100, Math.round((s.v / (s.max || 1)) * 100)))}%`;

function StatRow({ s, i, editing, put, remove }: { s: RpgStat; i: number; editing: boolean; put: (patch: Partial<RpgStat>) => void; remove: () => void }) {
  const num = (raw: string, min: number) => Math.max(min, Math.min(PAIR_FRAME_LIMITS.statMax, Math.round(Number(raw) || 0)));
  return (
    <div className={styles.st} data-testid="frame-rpg-stat">
      <span className={styles.k}>
        <Field value={s.k} onCommit={(v) => put({ k: v })} label={RPG.statName} placeholder={RPG.statPh} editing={editing} size={6} maxLength={PAIR_LIMITS.field} />
        {!editing && !s.k.trim() && RPG.statPh}
      </span>
      <span className={styles.gauge} aria-hidden="true">
        <i style={{ width: pct(s), background: statColor(s, i) }} />
      </span>
      {editing ? (
        <span className={styles.estat}>
          <input type="color" className={styles.ecolor} value={statColor(s, i)} onChange={(e) => put({ c: e.target.value.toLowerCase() })} aria-label={RPG.statColor(s.k.trim() || RPG.statPh)} />
          <input type="number" className={styles.enum} min={0} max={PAIR_FRAME_LIMITS.statMax} defaultValue={s.v} aria-label={RPG.statValue} onBlur={(e) => num(e.target.value, 0) !== s.v && put({ v: num(e.target.value, 0) })} />
          <span>/</span>
          <input type="number" className={styles.enum} min={1} max={PAIR_FRAME_LIMITS.statMax} defaultValue={s.max} aria-label={RPG.statMax} onBlur={(e) => num(e.target.value, 1) !== s.max && put({ max: num(e.target.value, 1) })} />
          <button type="button" className={fs.erm} aria-label={RPG.statRemove} onClick={remove}>
            <Icon name="minus" size={12} />
          </button>
        </span>
      ) : (
        <span className={styles.sv}>{s.k.trim().toUpperCase() !== "HEIGHT" && s.v >= s.max ? RPG.max : String(s.v)}</span>
      )}
    </div>
  );
}

export function RpgProfile({ ctx, fx, c, rc, setChar, viewAt }: { ctx: FrameCtx; fx: FrameEdit; c: PairChar; rc: RpgChar; setChar: (fn: (c: RpgChar) => RpgChar) => void; viewAt: (label: string) => void }) {
  const { editing, narrow } = ctx;
  const stats = rc.stats;
  const putStat = (i: number, patch: Partial<RpgStat>) => setChar((x) => ({ ...x, stats: x.stats.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  return (
    <div className={styles.pane} data-testid="frame-rpg-profile">
      <div className={styles.who}>
        <FramePic img={c.bust?.img} ratio={1} crop={c.bust?.crop} label={FRAME_PIC.bust(charName(c))} editing={editing} onEdit={() => fx.pickChar(c.key, "bust")} onView={() => viewAt(FRAME_PIC.bust(charName(c)))} className={styles.bust} style={{ borderColor: c.point }} />
        <div className={styles.whoText}>
          <strong className={styles.name}>
            {editing ? <Field value={c.name} onCommit={(v) => fx.setChar(c.key, { name: v })} label={`${PAIRTAB.charPh(c.key)} 이름`} placeholder={PAIRTAB.charPh(c.key)} editing size={8} maxLength={PAIR_LIMITS.field} /> : shown(c)}
          </strong>
          {(editing || rc.cls.trim()) && (
            <span className={styles.dim}>
              {RPG.cls}
              <Field value={rc.cls} onCommit={(v) => setChar((x) => ({ ...x, cls: v }))} label={RPG.clsAria} placeholder={RPG.clsPh} editing={editing} size={12} maxLength={PAIR_LIMITS.field} />
            </span>
          )}
          <span className={styles.lvLine}>
            {editing ? (
              <>
                Lv.
                <Field value={rc.lv} onCommit={(v) => setChar((x) => ({ ...x, lv: v.trim() }))} label={RPG.lvAria} placeholder={RPG.lvPh} editing size={4} maxLength={PAIR_LIMITS.short} />
                {" · "}
                <Field value={c.h} onCommit={(v) => fx.setChar(c.key, { h: v.trim() })} label={FULL.heightAria} editing size={3} maxLength={PAIR_LIMITS.short} />
                cm ·{" "}
                <Field value={c.sex} onCommit={(v) => fx.setChar(c.key, { sex: v })} label={FULL.sex} placeholder={PAIRTAB.sex} editing size={5} maxLength={PAIR_LIMITS.field} />
              </>
            ) : (
              [rc.lv.trim() ? RPG.lv(rc.lv.trim()) : "", `${c.h}cm`, c.sex.trim()].filter(Boolean).join(" · ")
            )}
          </span>
        </div>
      </div>

      {(editing || stats.length > 0) && (
        <div className={styles.stats}>
          {stats.map((s, i) => (
            <StatRow key={i} s={s} i={i} editing={editing} put={(patch) => putStat(i, patch)} remove={() => setChar((x) => ({ ...x, stats: x.stats.filter((_, j) => j !== i) }))} />
          ))}
          {editing && stats.length < PAIR_FRAME_LIMITS.stats && (
            <button type="button" className={fs.eadd} onClick={() => setChar((x) => ({ ...x, stats: [...x.stats, { k: "", v: 50, max: 100, c: "" }] }))}>
              {RPG.addStat}
            </button>
          )}
        </div>
      )}

      {(editing || c.feats.some((f) => f.trim())) && (
        <div>
          {!narrow && <div className={styles.k}>{RPG.feats}</div>}
          <div className={styles.feats}>
            <FeatRows c={c} editing={editing} fx={fx} />
          </div>
        </div>
      )}

      {!narrow && (
        <div className={styles.colors}>
          <span className={styles.k}>{RPG.color}</span>
          <span className={styles.chip}>
            <i style={{ background: c.hair }} />
            {RPG.hair}
          </span>
          <span className={styles.chip}>
            <i style={{ background: c.eye }} />
            {RPG.eye}
          </span>
        </div>
      )}

      {(editing || c.note.trim()) && (
        <div className={styles.note}>
          {RPG.note}
          <Field value={c.note} onCommit={(v) => fx.setChar(c.key, { note: v })} label={FULL.note} placeholder={RPG.notePh} editing={editing} multiline maxLength={PAIR_LIMITS.field} />
        </div>
      )}
    </div>
  );
}

/** 대사 탭의 한 창(이름 딱지 · 글 · ▼) */
function TalkBox({ c, text, dim, editing, onCommit, placeholder }: { c: PairChar; text: string; dim?: boolean; editing: boolean; onCommit?: (v: string) => void; placeholder: string }) {
  return (
    <div className={[styles.win, styles.talk].join(" ")} style={dim ? { opacity: 0.75 } : undefined} data-testid="frame-rpg-talk">
      <span className={styles.talkName}>{shown(c)}</span>
      {editing && onCommit ? (
        <p className={styles.talkText}>
          <Field value={text} onCommit={onCommit} label={RPG.talkAria} placeholder={placeholder} editing multiline maxLength={PAIR_LIMITS.field} />
        </p>
      ) : (
        <p className={[styles.talkText, dim ? "" : styles.tw].join(" ")}>{text}</p>
      )}
      {!dim && (
        <span className={styles.blink} aria-hidden="true">
          ▼
        </span>
      )}
    </div>
  );
}

export function RpgTalk({ ctx, fx, c, rf, setChar }: { ctx: FrameCtx; fx: FrameEdit; c: PairChar; rf: RpgFrame; setChar: (k: CharKey, fn: (c: RpgChar) => RpgChar) => void }) {
  const { editing, narrow, pair: p } = ctx;
  // 대사 탭의 대사는 RPG에만 — 비우면 같이 쓰는 "대사 한 줄"(확정 2026-12-03)
  const say = (k: CharKey) => rpgCharOf(rf, k).talk.trim() || fx.byKey(k).line.trim();
  const other = fx.byKey(fx.nextKey(c.key));
  const calls = p.rels.map((r) => r.call.trim()).filter(Boolean);
  return (
    <div className={styles.pane}>
      {(editing || say(c.key)) && (
        <TalkBox c={c} text={editing ? rpgCharOf(rf, c.key).talk : say(c.key)} editing={editing} onCommit={(v) => setChar(c.key, (x) => ({ ...x, talk: v }))} placeholder={c.line.trim() || RPG.talkPh} />
      )}
      {!narrow && !editing && other.key !== c.key && say(other.key) && <TalkBox c={other} text={say(other.key)} dim editing={false} placeholder="" />}
      {editing ? (
        <div className={styles.relEdit}>
          <Relations p={p} editing fx={fx} memo={false} />
        </div>
      ) : (
        (p.rel_title.trim() || calls.length > 0) && (
          <div className={styles.dimSmall}>
            {p.rel_title.trim() ? `${RPG.relLine}${p.rel_title.trim()}` : ""}
            {calls.length ? `${p.rel_title.trim() ? RPG.callLine : RPG.callOnly}${calls.join(" · ")}` : ""}
          </div>
        )
      )}
    </div>
  );
}

/** 그림 탭 — 이 틀에 넣은 그림만(arts). 0장이면 보기에서는 빈칸 · 편집 중엔 [+ 그림 추가] */
export function RpgArt({ ctx, rf, set }: { ctx: FrameCtx; rf: RpgFrame; set: (fn: (r: RpgFrame) => RpgFrame) => void }) {
  const { editing } = ctx;
  const list = rf.arts.map((a, i) => ({ img: a.img, label: FRAME_PIC.art(i + 1) }));
  function pickArt(i: number | null) {
    const cur = i === null ? null : rf.arts[i]!;
    ctx.pick({
      title: FRAME_PIC.art(i === null ? rf.arts.length + 1 : i + 1),
      slots: [{ key: "one", label: "1:1", ratio: FRAME_RATIO2.art }],
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) =>
        set((r) => ({
          ...r,
          arts: i === null ? [...r.arts, { img: v.img, crops: v.crops }].slice(0, PAIR_FRAME_LIMITS.arts) : r.arts.map((a, j) => (j === i ? { img: v.img, crops: v.crops } : a)),
        })),
    });
  }
  return (
    <div className={[styles.pane, styles.arts].join(" ")} data-testid="frame-rpg-art">
      {rf.arts.map((a, i) => (
        <span key={i} className={styles.artWrap}>
          <FramePic img={a.img} ratio={FRAME_RATIO2.art} crop={a.crops.one} label={FRAME_PIC.art(i + 1)} editing={editing} onEdit={() => pickArt(i)} onView={() => ctx.view(list, i)} className={styles.art} />
          {editing && (
            <button type="button" className={[fs.erm, styles.artRm].join(" ")} aria-label={RPG.artRemove(i + 1)} onClick={() => set((r) => ({ ...r, arts: r.arts.filter((_, j) => j !== i) }))}>
              <Icon name="minus" size={12} />
            </button>
          )}
        </span>
      ))}
      {editing && rf.arts.length < PAIR_FRAME_LIMITS.arts && (
        <button type="button" className={[fs.eadd, styles.artAdd].join(" ")} onClick={() => pickArt(null)}>
          {RPG.addArt}
        </button>
      )}
    </div>
  );
}
