"use client";
/** 시스템 연습실의 버튼(28 문서 8-2) — 시험용 홈의 GM에게만 보여요(서버가 정해요: lib/world/server/lab.ts). 진짜 홈에는 이 칸이 없어요 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { bgmSource } from "@/lib/media/youtube";
import { w_lab, w_lab_bgm } from "@/lib/world/data";
import { LAB_MAD_PICKS, type LabMadPick } from "@/lib/world/labMut";
import { HAPPEN } from "@/lib/world/limits";
import { HT } from "@/lib/world/textHappen";
import { whyText } from "@/lib/world/text";
import { BT } from "@/lib/world/textBag";
import type { LabOp, PlayChar, PlayRoom } from "@/lib/world/types";
import bagCss from "./bag.module.css";
import { LabBig } from "./LabBig";

const L = BT.lab;
export function LabBox({ world, room, c, onDone }: { world: string; room: PlayRoom; c: PlayChar; onDone: () => Promise<void> }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const [song, setSong] = useState("");
  const songBad = song.trim() !== "" && !bgmSource(song);
  // [연습 브금 넣기] — 블록 편집기(W9-④)가 생기기 전까지 [브금 바꾸기] 블록에 곡을 넣는 길
  const putSong = async () => {
    if (!bgmSource(song)) return toast.show(HT.lab.songBad);
    setBusy(true);
    const r = await w_lab_bgm(room.id, song.trim()).catch(() => null);
    await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && q.queryKey[2] === "w_entries" }).catch(() => undefined);
    setBusy(false);
    toast.show(r?.ok ? HT.lab.songDid(r.data.n) : whyText(r && !r.ok ? r.reason : undefined, BT.fail));
  };
  const run = async (op: LabOp) => {
    setAsk(false);
    setBusy(true);
    const r = await w_lab(room.id, op, op === "give" || op === "blocks" || op === "places" || op === "ripe" ? null : c.id).catch(() => null);
    // 연습 진입 · 플래그 · 가방이 바뀌면 진입 버튼 줄도 새로 받아요(연습 단추는 대화 줄을 안 남겨서 줄 모양으로는 못 알아채요)
    await Promise.all([onDone(), qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" && (q.queryKey[2] === "w_entries" || q.queryKey[2] === "w_places" || q.queryKey[2] === "w_craft" || q.queryKey[2] === "w_farm" || q.queryKey[2] === "w_base" || q.queryKey[2] === "w_store" || q.queryKey[2] === "w_pet") }).catch(() => undefined)]);
    setBusy(false);
    toast.show(r?.ok ? (op === "turn" || op === "hour" || op === "reset" || op === "claim" ? L.toOne(c.name, L.did[op]) : L.did[op]) : whyText(r && !r.ok ? r.reason : undefined, BT.fail));
  };
  // [광기 증상 고르기] — 넷 가운데 무작위라 보고 싶은 증상이 안 나올 때(W8-②-나 확인 2026-12-27)
  const pickMad = async (k: LabMadPick) => {
    setBusy(true);
    const r = await w_lab(room.id, "mad", k).catch(() => null);
    await onDone();
    setBusy(false);
    toast.show(!r?.ok ? whyText(r && !r.ok ? r.reason : undefined, BT.fail) : !r.data.n ? L.mad.none : k === "any" ? L.mad.any : L.mad.did(L.mad.pick[k]));
  };
  return (
    <section className={bagCss.lab} data-testid="lab" aria-label={L.head}>
      <p>{L.head}</p>
      <p data-testid="lab-who">{L.who(c.name)}</p>
      {ask ? (
        <>
          <p>{L.resetAsk(c.name)}</p>
          <div className={bagCss.acts}>
            <Button data-k="btn" onClick={() => void run("reset")} data-testid="lab-reset-go">
              {L.reset}
            </Button>
            <Button data-k="btn" onClick={() => setAsk(false)}>
              {BT.cancel}
            </Button>
          </div>
        </>
      ) : (
        <div className={bagCss.acts}>
          <Button data-k="btn" disabled={busy} onClick={() => void run("give")} data-testid="lab-give">
            {L.give}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("claim")} data-testid="lab-claim">
            {L.claim}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("turn")} data-testid="lab-turn">
            {L.turn}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("hour")} data-testid="lab-hour">
            {L.hour}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => setAsk(true)} data-testid="lab-reset">
            {L.reset}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("blocks")} data-testid="lab-blocks">
            {L.blocks}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("flag")} data-testid="lab-flag">
            {L.flag}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("places")} data-testid="lab-places">
            {L.places}
          </Button>
          <Button data-k="btn" disabled={busy} onClick={() => void run("ripe")} data-testid="lab-ripe">
            {L.ripe}
          </Button>
        </div>
      )}
      <p>{L.mad.head}</p>
      <div className={bagCss.acts}>
        {LAB_MAD_PICKS.map((k) => (
          <Button key={k} data-k="btn" disabled={busy} onClick={() => void pickMad(k)} data-testid={`lab-mad-${k}`}>
            {L.mad.pick[k]}
          </Button>
        ))}
      </div>
      <label className={bagCss.labSong}>
        <span>{HT.lab.song}</span>
        <input
          value={song}
          maxLength={HAPPEN.bgmUrl}
          placeholder={HT.lab.songPh}
          inputMode="url"
          aria-invalid={songBad || undefined}
          onChange={(e) => setSong(e.target.value)}
          data-testid="lab-song"
        />
      </label>
      {songBad ? <p className={bagCss.labErr}>{HT.lab.songBad}</p> : <p>{HT.lab.songHint}</p>}
      <div className={bagCss.acts}>
        <Button data-k="btn" disabled={busy || !song.trim() || songBad} onClick={() => void putSong()} data-testid="lab-song-put">
          {HT.lab.songPut}
        </Button>
      </div>
      <LabBig world={world} room={room} busy={busy} setBusy={setBusy} />
    </section>
  );
}
