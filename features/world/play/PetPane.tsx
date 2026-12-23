"use client";
/**
 * 펫창(W7-④ · 시안 World-Sys `sxPetV` · D11-W7-4 3장) — 한 마리의 모습 · 체력과 성장 막대 · 능력 · 먹이 · 배고픔 · 버프 줄 사람.
 * - [먹이 주기] · [이름 짓기] · 버프 줄 사람 고르기 · [놓아주기](한 번 물어요). 그 방에 든 내 캐릭터일 때만 눌러져요.
 * - 화면은 무엇을 · 누구에게만 보내요. 체력 · 성장은 서버의 답을 그대로 그려요(Y136).
 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useDoor } from "@/lib/data/useDoor";
import { w_pet, w_pet_buff, w_pet_feed, w_pet_free, w_pet_name } from "@/lib/world/data";
import { PET } from "@/lib/world/limits";
import { KT } from "@/lib/world/textCraft";
import { LV as T } from "@/lib/world/textPet";
import type { PetView } from "@/lib/world/types";
import world from "../world.module.css";
import play from "./play.module.css";
import bagCss from "./bag.module.css";
import styles from "./quest.module.css";
import { Bar, Facts, PaneWait, WhoPick, useFresh, useMake, useWho, type PaneProps } from "./SysParts";

export function PetPane({ v, room, tick, onDone }: PaneProps) {
  const who = useWho({ v, room });
  const { c } = who;
  const q = useDoor("w_pet", [c?.id ?? "", room?.id ?? null], () => w_pet(c!.id, room?.id ?? null), !!c, true);
  const got: PetView | null = q.data?.ok ? q.data.data : null;
  useFresh(q.refetch, tick, []);
  return (
    <div className={`${play.sc} ${styles.pane}`} data-k="sc" data-testid="pet-pane">
      <h3 data-k="sub">{T.title}</h3>
      <WhoPick {...who} label={T.pick} />
      {!c || !got ? (
        <PaneWait none={!c} pending={q.isPending} why={q.data && !q.data.ok ? q.data.reason : undefined} retry={() => void q.refetch()} />
      ) : !got.pet ? (
        <p className={world.small} data-testid="pet-none">
          {got.gone ? T.left(got.gone) : T.none(got.char.name)}
        </p>
      ) : (
        <Body key={got.char.id} at={room?.id ?? ""} got={got} p={got.pet} onDone={onDone} />
      )}
    </div>
  );
}

type Pet = NonNullable<PetView["pet"]>;
function Body({ at, got, p, onDone }: { at: string; got: PetView; p: Pet; onDone: () => void }) {
  const [want, setWant] = useState("");
  const [name, setName] = useState<string | null>(null);
  const [ask, setAsk] = useState(false);
  const act = useMake(onDone);
  const me = got.char.id;
  const off = act.busy || !got.can;
  // 처음에는 지금 달라질 것이 있는 먹이를 골라 둬요(체력이 찼는데 체력만 주는 먹이를 권하지 않게)
  const useful = (f: Pet["mine"][number]) => (f.hp > 0 && p.hp < p.max) || (f.grow > 0 && p.left > 0);
  const have = p.mine.filter((f) => f.have > 0);
  const food = have.find((f) => f.item === want) ?? have.find(useful) ?? have[0];
  const idle = !!food && !useful(food);
  const said = (r: { res?: { text: string } }) => r.res?.text ?? "";
  // 버프 줄 사람이 이 방에 없으면(다른 방) 그 이름도 고른 채로 보여요
  const mates = p.mates.some((m) => m.id === p.to.id) ? p.mates : [{ id: p.to.id, n: p.to.n, own: p.to.id === me }, ...p.mates];
  return (
    <>
      {!got.can ? <p className={world.small}>{KT.away}</p> : null}
      <section className={styles.it} data-k="qit" data-ready={p.low ? "1" : undefined} aria-label={p.n} data-testid="pet-card">
        <div className={styles.petHead}>
          <span>
            <b data-testid="pet-name">{p.n}</b>
            <small>{[p.name ? p.kind : "", p.stage].filter(Boolean).join(" · ")}</small>
          </span>
          {p.low ? (
            <span className={styles.mark} data-testid="pet-low">
              {T.low}
            </span>
          ) : null}
        </div>
        {p.pic ? <CroppedImage img={{ file: p.pic }} ratio={null} alt={p.stage || p.kind} className={bagCss.pic} /> : null}
        {p.help ? <p>{p.help}</p> : null}
        <div className={styles.petBar}>
          <small>
            {T.hp} {p.hp} / {p.max}
          </small>
          <Bar pct={Math.round((100 * p.hp) / Math.max(1, p.max))} label={T.hp} />
        </div>
        {p.stages ? (
          <div className={styles.petBar}>
            <small>{p.left > 0 ? T.growTo(p.grow, p.left) : T.grown}</small>
            <Bar pct={p.pct} label={T.grow} />
          </div>
        ) : null}
        <Facts
          rows={[
            [T.row.can, T.role[p.role]],
            ...(p.role === "none" ? [] : ([[T.row.buff, p.buff ? T.buffTo(p.buff, p.to.away ? got.char.name : p.to.n) : T.buffNone]] as const)),
            ...(p.stages ? ([[T.row.raise, T.raise(p.withN)]] as const) : []),
            [T.row.feed, p.eats.map((f) => T.feed(f.n, f.grow, f.hp)).join(", ") || T.feedNone],
            [T.row.hungry, T.hunger(p.hunger.when, p.hunger.every, p.hunger.amt)],
          ]}
        />
        {p.buff ? (
          <label className={styles.pickRow}>
            <small>{T.buffWho}</small>
            <select className={world.input} value={p.to.id} disabled={off} onChange={(e) => void act.run(() => w_pet_buff(at, me, e.target.value), said)} data-testid="pet-buff">
              {mates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.own ? T.owner(m.n) : m.n}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {p.to.away ? <small data-testid="pet-away">{T.buffBack(p.to.n)}</small> : null}
        {have.length > 1 ? (
          <label className={styles.pickRow}>
            <small>{T.feedWho}</small>
            <select className={world.input} value={food?.item ?? ""} onChange={(e) => setWant(e.target.value)} data-testid="pet-food">
              {have.map((f) => (
                <option key={f.item} value={f.item}>
                  {T.feed(f.n, f.grow, f.hp)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className={styles.acts} data-full="1">
          <Button data-k="btn pri" tone="solid" disabled={off || idle || !food} onClick={() => void act.run(() => w_pet_feed(at, me, food!.item), said)} data-testid="pet-feed">
            {food ? T.feedGo(food.n, food.have) : T.feedNone}
          </Button>
        </div>
        {p.full || idle ? <p className={styles.why}>{p.full ? T.feedFull : T.feedIdle}</p> : null}
        {name !== null ? (
          <>
            <label className={styles.pickRow}>
              <small>{T.renameLabel}</small>
              <input className={world.input} value={name} maxLength={PET.name} autoFocus onChange={(e) => setName(e.target.value)} data-testid="pet-rename-in" />
            </label>
            <small>{T.renameHint(p.kind, PET.name)}</small>
            <div className={styles.acts}>
              <Button data-k="btn pri" tone="solid" disabled={off} onClick={() => void act.run(() => w_pet_name(at, me, name.trim()), said).then((r) => r && setName(null))} data-testid="pet-rename-go">
                {T.renameGo}
              </Button>
              <Button data-k="btn" onClick={() => setName(null)}>
                {T.freeStop}
              </Button>
            </div>
          </>
        ) : ask ? (
          <div role="alert">
            <p className={styles.why}>
              {T.freeTitle(p.n)} {T.freeAsk}
            </p>
            <div className={styles.acts}>
              <Button data-k="btn" tone="danger" disabled={off} onClick={() => void act.run(() => w_pet_free(at, me), said).then(() => setAsk(false))} data-testid="pet-free-go">
                {T.freeGo}
              </Button>
              <Button data-k="btn" onClick={() => setAsk(false)}>
                {T.freeStop}
              </Button>
            </div>
          </div>
        ) : (
          <div className={styles.acts}>
            <Button data-k="btn" disabled={off} onClick={() => setName(p.name)} data-testid="pet-rename">
              {T.rename}
            </Button>
            <Button data-k="btn" tone="danger" disabled={off} onClick={() => setAsk(true)} data-testid="pet-free">
              {T.free}
            </Button>
          </div>
        )}
      </section>
      <p className={world.small}>{T.foot}</p>
    </>
  );
}
