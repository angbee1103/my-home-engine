"use client";
/**
 * 무전 창(W7-③ · 시안 World-Play "무전" · D11-W7-3 4장) — 입력 칸의 [+] › 무전. 말하는 캐릭터로 다른 대화방에 한마디.
 * - 보낼 수 있는 방만 나와요(참여자만 · 숨긴 방 · 완료한 방 · 볼 수 없는 장소의 방은 서버가 아예 안 줘요 — Y127). 안 닿는 방은 까닭과 같이 막혀요.
 * - 보내면 두 방에 한 줄씩 남아요. 제한(하루 횟수 · 화폐 · 아이템)은 여기서 보여 주고, 마지막 답은 서버예요.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { w_radio, w_radio_send } from "@/lib/world/data";
import { COMM } from "@/lib/world/limits";
import { whyText } from "@/lib/world/text";
import { len } from "@/lib/world/text-clean";
import { CMT } from "@/lib/world/textLetter";
import type { PlayRoom, RadioView } from "@/lib/world/types";
import world from "../world.module.css";
import bagCss from "./bag.module.css";
import styles from "./play.module.css";
import quest from "./quest.module.css";

const T = CMT.box;
type Props = { room: PlayRoom; char: { id: string; name: string }; onClose: () => void; /** 이 방의 줄을 새로 */ onDone: () => void };

const whyOf = (g: RadioView): string => {
  const pl = g.names.places.join(" · ");
  if (g.why === "comm_item") return T.why.comm_item(g.names.item || g.set.n);
  if (g.why === "comm_here") return T.why.comm_here(pl);
  if (g.why === "comm_day") return T.why.comm_day(g.set.day);
  if (g.why === "no_money") return T.why.no_money(g.set.coin, g.have, g.coin);
  return g.why === "comm_bat" ? T.why.comm_bat(g.names.bat || g.set.n) : "";
};
const limOf = (g: RadioView): string =>
  g.set.lim === "day" ? T.lim.day(Math.max(0, g.set.day - g.used), g.set.day) : g.set.lim === "coin" ? T.lim.coin(g.set.coin, g.have, g.coin) : g.set.lim === "bat" ? T.lim.bat(g.names.bat || g.set.n, g.have) : T.lim.none;

export function RadioBox({ room, char, onClose, onDone }: Props) {
  const q = useDoor("w_radio", [char.id, room.id], () => w_radio(char.id, room.id), true, true);
  const got = q.data?.ok ? q.data.data : null;
  return (
    <Dialog open onClose={onClose} title={got && got.set.n !== T.title ? `${T.title} · ${got.set.n}` : T.title} keepOnOutside testId="radio-box">
      {got ? <Form room={room} got={got} onClose={onClose} onDone={onDone} /> : <p className={world.small}>{q.isPending ? T.loading : whyText(q.data && !q.data.ok ? q.data.reason : undefined, T.fail)}</p>}
    </Dialog>
  );
}

function Form({ room, got, onClose, onDone }: { room: PlayRoom; got: RadioView; onClose: () => void; onDone: () => void }) {
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const qc = useQueryClient();
  const stopped = whyOf(got);
  const pick = got.rooms.find((r) => r.id === to && !r.far);
  const why = stopped || (!got.rooms.length ? "" : !pick ? T.why.to : !text.trim() ? T.why.text : "");
  const use = got.set.use === "item" ? T.use.item(got.names.item || got.set.n) : got.set.use === "place" ? T.use.place(got.names.places.join(" · ")) : "";
  const send = async () => {
    if (!pick || why || busy) return;
    setBusy(true);
    const r = await w_radio_send(room.id, got.char.id, pick.id, text.trim()).catch(() => null);
    setBusy(false);
    // 화폐 · 배터리 · 남은 횟수 · 그사이 닫힌 방
    void qc.invalidateQueries({ predicate: (x) => x.queryKey[0] === "door" && (x.queryKey[2] === "w_radio" || x.queryKey[2] === "w_bag" || x.queryKey[2] === "w_entries") });
    if (!r?.ok) return toast.show(whyText(r && !r.ok ? r.reason : undefined, T.fail));
    toast.show(T.sent(pick.name));
    onDone();
    onClose();
  };
  return (
    <form
      className={quest.write}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <p>
        <b>{T.who(got.char.name)}</b>
      </p>
      {use ? <p className={world.small}>{use}</p> : null}
      <span>{T.to}</span>
      {got.rooms.length ? (
        <div className={styles.people} data-k="seg" role="group" aria-label={T.to} data-testid="radio-rooms">
          {got.rooms.map((r) => (
            <button key={r.id} type="button" aria-pressed={r.id === pick?.id} disabled={!!r.far} onClick={() => setTo(r.id)}>
              {r.name}
              {r.far ? <small> · {r.far === "comm_noitem" ? T.far.comm_noitem(got.names.item || got.set.n) : T.far[r.far]}</small> : null}
            </button>
          ))}
        </div>
      ) : (
        <p className={world.small}>{T.none}</p>
      )}
      <label>
        <span>
          {T.text} <small>{T.count(len(text))}</small>
        </span>
        <input className={world.input} value={text} maxLength={COMM.text} onChange={(e) => setText(e.target.value)} data-testid="radio-text" />
      </label>
      <p className={world.small} data-testid="radio-lim">
        {limOf(got)}
      </p>
      {why ? (
        <p className={world.small} data-testid="radio-why">
          {why}
        </p>
      ) : null}
      <div className={bagCss.acts}>
        <Button type="submit" data-k="btn pri" tone="solid" disabled={busy || !pick || !!why} data-testid="radio-send">
          {T.send}
        </Button>
        <Button type="button" data-k="btn" onClick={onClose}>
          {T.close}
        </Button>
      </div>
    </form>
  );
}
