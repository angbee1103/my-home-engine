"use client";
/** 제작창 · 키우기창이 같이 쓰는 조각(W7-①) — 누구의 창인지 고르기 · 일 하나 하기 · 끝나는 때에 새로 받기 · 펼치는 줄 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import type { Result } from "@/lib/data/types";
import { firstShown } from "@/lib/world/bagView";
import { whyText } from "@/lib/world/text";
import { KT } from "@/lib/world/textCraft";
import type { MakeDone, PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import world from "../world.module.css";
import { useGmOn } from "./gmMode";
import play from "./play.module.css";
import styles from "./quest.module.css";

/** 제작 · 키우기로 바뀌면 새로 받는 문 — 두 창 · 가방 · 진입 줄(딱지 · 조건) · 퀘스트의 진행도 · MPC 창의 가진 물건 */
const DOORS: readonly unknown[] = ["w_craft", "w_farm", "w_bag", "w_entries", "w_quests", "w_board", "w_mpc", "w_base", "w_store", "w_letters", "w_growth", "w_radio", "w_pet", "w_bond", "w_draw_look", "w_dex"];
type Prop = { v: PlayView; room: PlayRoom | null };
export type PaneProps = Prop & { tick: string; onDone: () => void };

/** 누구의 창인가 — 내 캐릭터 · GM 모드면 이 방의 캐릭터 모두를 보기만 · all = 모두가 보는 창이라 내 캐릭터가 없는 사람(구경꾼)은 이 세계의 캐릭터 모두에서(W7-⑤) */
export function useWho({ v, room, all }: Prop & { all?: boolean }): { list: PlayChar[]; c: PlayChar | undefined; pick: (id: string) => void } {
  const gmOn = useGmOn(v.gm);
  const mine = v.chars.filter((c) => c.mine && !c.gone);
  const list = gmOn ? [...mine, ...v.chars.filter((c) => !c.mine && !c.gone && room?.chars.includes(c.id))] : all && !mine.length ? v.chars.filter((c) => !c.gone) : mine;
  const [at, pick] = useState("");
  const first = firstShown(v, room);
  return { list, c: list.find((x) => x.id === at) ?? list.find((x) => x.id === first?.id) ?? list[0], pick };
}
const WHO_BTNS = 6;
export function WhoPick({ list, c, pick, label }: ReturnType<typeof useWho> & { label: string }) {
  if (list.length < 2) return null;
  // 여럿이면(구경꾼 · 사람이 많은 방) 버튼 줄이 창을 다 차지하지 않게 고르는 칸으로
  if (list.length > WHO_BTNS)
    return (
      <label className={styles.pickRow}>
        <small>{label}</small>
        <select className={world.input} value={c?.id ?? ""} onChange={(e) => pick(e.target.value)} data-testid="who-pick">
          {list.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </label>
    );
  return (
    <div className={play.seg} data-k="seg" role="group" aria-label={label}>
      {list.map((x) => (
        <button key={x.id} type="button" aria-pressed={x.id === c?.id} onClick={() => pick(x.id)}>
          {x.name}
        </button>
      ))}
    </div>
  );
}

/** 자료를 새로 — 대화 아닌 줄이 올 때(tick) · 다음에 끝나는 때(times 가운데 가장 이른 것) */
export function useFresh(refetch: () => unknown, tick: string, times: readonly string[]): void {
  const seen = useRef(tick);
  useEffect(() => {
    if (seen.current === tick) return;
    seen.current = tick;
    void refetch();
  }, [tick, refetch]);
  const next = times.length ? times.reduce((a, b) => (a < b ? a : b)) : "";
  useEffect(() => {
    if (!next) return;
    // 기기 시계가 조금 빨라도 서버가 "다 됐다"고 할 때까지 잠깐씩만 다시 물어요
    const wait = Math.max(3_000, Date.parse(next) - Date.now() + 800);
    if (wait > 86_400_000) return;
    const t = setInterval(() => void refetch(), wait);
    return () => clearInterval(t);
  }, [next, refetch]);
}

/** 일 하나 — 됐으면 알림을 띄우고 창들을 새로 · 안 됐으면 까닭. 돌려주는 값 = 됐나 · 결과 글 */
export function useMake(onDone: () => void) {
  const client = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (job: () => Promise<Result<MakeDone>>, said: (r: MakeDone) => string): Promise<MakeDone | null> => {
    if (busy) return null;
    setBusy(true);
    const r = await job().catch(() => null);
    const got = r?.ok === true && !r.data.settled ? r.data : null;
    toast.show(got ? said(got) : whyText(r && !r.ok ? r.reason : undefined, KT.actFail));
    onDone();
    await client.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && DOORS.includes(x.queryKey[2]) });
    setBusy(false);
    return got;
  };
  return { busy, run };
}

/** 불러오는 중 · 못 불러옴 · 내 캐릭터 없음 */
export function PaneWait({ none, pending, why, retry }: { none: boolean; pending: boolean; why?: Parameters<typeof whyText>[0]; retry: () => void }) {
  if (none) return <p className={world.small}>{KT.noChar}</p>;
  return (
    <p className={world.small}>
      {pending ? KT.loading : whyText(why, KT.fail)}{" "}
      {!pending ? (
        <Button data-k="btn" onClick={retry}>
          {KT.retry}
        </Button>
      ) : null}
    </p>
  );
}

/** 펼치는 한 줄(시안 .xit) — 머리를 누르면 펼쳐요 */
export function Row({ name, sub, mark, ready, open, onOpen, testId, children }: { name: string; sub: string; mark?: string; ready?: boolean; open: boolean; onOpen: () => void; testId: string; children: ReactNode }) {
  return (
    <li className={styles.it} data-k="qit" data-ready={ready ? "1" : undefined} data-testid={testId}>
      <button type="button" className={styles.head} aria-expanded={open} onClick={onOpen} data-testid={`${testId}-head`}>
        <span>
          <b>{name}</b>
          <small>{sub}</small>
        </span>
        <span className={styles.mark}>
          {mark || null}
          <Icon name={open ? "chevronUp" : "chevronDown"} size={14} />
        </span>
      </button>
      {open ? children : null}
    </li>
  );
}
/** 이름 — 값 줄들 */
export function Facts({ rows }: { rows: readonly (readonly [string, string])[] }) {
  return (
    <dl className={styles.kv}>
      {rows.map(([k, x]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{x}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div className={styles.bar} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}
