"use client";
/**
 * 회복 창(W8-① · 시안 World-Play "회복") — 입력 칸의 [+] › 회복. 말하는 캐릭터로 이 방의 살아 있는 캐릭터(나도)를 회복해요.
 * 단계는 플레이어가 롤플을 보고 골라요. 값은 서버가 정해요(전투의 회복과 같은 셈). 전투 중이면 행동 줄에서 해요.
 * 회복 횟수를 정한 세계면 남은 횟수를 보여 줘요(가방 문의 행동 횟수 — 주인 · GM 쪽만 받아요 · W10-①-가).
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { w_bag, w_heal } from "@/lib/world/data";
import type { BarKey } from "@/lib/world/keys";
import { whyText } from "@/lib/world/text";
import { FT } from "@/lib/world/textBattle";
import type { PlayChar, PlayRoom, PlayView } from "@/lib/world/types";
import { PRT } from "@/lib/world/textPair";
import { matesOf } from "./PairBar";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import quest from "./quest.module.css";

const T = FT.heal;

export function HealBox({ v, room, char, fighting, onClose, onDone }: { v: PlayView; room: PlayRoom; char: PlayChar; /** 지금 이 전투에서 싸우는 중인가 */ fighting: boolean; onClose: () => void; onDone: () => void }) {
  const [k, setK] = useState<BarKey>(v.heals[0]!.k);
  const [to, setTo] = useState(char.id);
  const [lv, setLv] = useState(0);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();
  const bag = useDoor("w_bag", [char.id], () => w_bag(char.id), true, true);
  const cnt = bag.data?.ok ? bag.data.data.acts.find((a) => a.k === "heal") : undefined;
  const out = cnt?.left === 0;
  const h = v.heals.find((x) => x.k === k) ?? v.heals[0]!;
  // "페어만"인 상태면 이 방의 내 페어만(나 자신도 안 됨 — W8-③-가 · Y178)
  const mates = h.pair && v.pair ? matesOf(v.pair, char.id) : null;
  const here = room.chars.flatMap((id) => v.chars.filter((c) => c.id === id && !c.gone && c.body !== "dead" && (!mates || mates.includes(c.id))));
  const none = !here.length;
  const t = here.find((c) => c.id === to) ?? here[0] ?? char;
  const now = t.face.bars[h.k] ?? 0;
  const full = h.k === "pol" ? now <= 0 : now >= 100;
  const at = Math.min(lv, h.dice.length - 1);
  const sv = (h.statK === "stat" ? char.face.stats : char.face.traits)[h.stat] ?? 0;
  const go = async () => {
    setBusy(true);
    const r = await w_heal(room.id, char.id, h.k, t.id, at).catch(() => null);
    setBusy(false);
    void qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && (x.queryKey[2] === "w_bag" || x.queryKey[2] === "w_entries") });
    if (!r?.ok) return toast.show(whyText(r && !r.ok ? r.reason : undefined, T.fail));
    onDone();
    if (r.data.settled) return toast.show(T.late);
    onClose();
  };
  const row = <K extends string>(label: string, list: readonly { id: K; n: string }[], cur: K, pick: (id: K) => void, testId: string) => (
    <>
      <span>{label}</span>
      <div className={styles.people} data-k="seg" role="group" aria-label={label} data-testid={testId}>
        {list.map((x) => (
          <button key={x.id} type="button" aria-pressed={x.id === cur} onClick={() => pick(x.id)}>
            {x.n}
          </button>
        ))}
      </div>
    </>
  );
  return (
    <Dialog open onClose={onClose} title={T.title} testId="heal-box">
      <div className={quest.write}>
        <p>
          <b>{T.by(char.name)}</b>
        </p>
        {v.heals.length > 1 ? row(T.what, v.heals.map((x) => ({ id: x.k, n: x.n })), h.k, setK, "heal-what") : null}
        {none ? <p className={world.small} data-testid="heal-none">{PRT.healNone}</p> : row(T.who, here.map((c) => ({ id: c.id, n: c.id === char.id ? T.me(c.name) : c.name })), t.id, setTo, "heal-who")}
        {row(T.lv, h.dice.map((d, i) => ({ id: String(i), n: T.lvOf(i + 1, d) })), String(at), (id) => setLv(Number(id)), "heal-lv")}
        <p className={world.small} data-testid="heal-say">
          {none ? "" : `${T.now(h.n, now)} · `}
          {T.calc(h.statN, sv, h.dice[at]!, h.k === "pol")}
        </p>
        {cnt ? <p className={world.small} data-testid="heal-left">{`${T.left(cnt.left, cnt.max)}${out ? ` — ${T.out}` : ""}`}</p> : null}
        {fighting || (full && !none) ? <p className={world.small}>{fighting ? T.busy : T.full}</p> : null}
        <div className={bagCss.acts}>
          <Button data-k="btn pri" tone="solid" disabled={busy || none || full || fighting || out} onClick={() => void go()} data-testid="heal-go">
            {T.go}
          </Button>
          <Button data-k="btn" onClick={onClose}>
            {T.close}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
