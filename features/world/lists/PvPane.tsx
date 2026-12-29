"use client";
/** 오른쪽 미리보기(시안 11-3) — 고치는 중 값 그대로, 참여자에게 보일 모습. 내용은 lib/world/lists/preview.ts */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useDoor } from "@/lib/data/useDoor";
import { w_list_open } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { fill } from "@/lib/world/lists/check";
import { drawOnce } from "@/lib/world/lists/more";
import { hasCfg, previewCfg, previewOf, whereOf } from "@/lib/world/lists/preview";
import type { ListCtx, Raw } from "@/lib/world/lists/spec";
import { LK } from "@/lib/world/textKinds";
import { LT } from "@/lib/world/textList";
import { Kv, Pv, SayBox } from "../gm/Pv";
import gm from "../gm/gm.module.css";
import { RAR_HEX } from "./rar";
import type { ListDraft } from "./useListDraft";

export function PvPane({ worldId, kind, it, cfg, dr }: { worldId: string; kind: ListKind; it: string; cfg: boolean; dr: ListDraft }) {
  const e = dr.edits[it];
  // 고치는 칸(EditPane)과 같은 물음이라 서버에는 한 번만 가요
  const q = useDoor("w_list_open", [worldId, it], () => w_list_open(worldId, it), !!it && !cfg && !e, true);
  const open = e?.now ?? (q.data?.ok ? q.data.data : null);
  const p = cfg && hasCfg(kind) ? previewCfg(kind, dr.ctx) : open && open.kind === kind ? previewOf(kind, open.n, fill(kind, open.d, dr.ctx), dr.ctx) : null;
  return (
    <Pv where={p?.where ?? whereOf(kind)} testId="list-pv">
      {p ? (
        <>
          <div className={gm.card}>
            {p.pic ? <CroppedImage img={{ file: p.pic }} ratio={null} alt="" className={gm.pvPic} /> : null}
            <b>{p.t || LT.why.empty}</b>
            {p.chips.length ? (
              <div className={gm.chips}>
                {p.chips.map((c, i) => (
                  <span key={i} className={gm.chip} style={c.c ? { borderColor: RAR_HEX[c.c], color: `color-mix(in srgb, ${RAR_HEX[c.c]} 60%, var(--w-tx))` } : undefined}>
                    {c.t}
                  </span>
                ))}
              </div>
            ) : null}
            {p.d ? <p>{p.d}</p> : null}
            <Kv rows={p.kv} />
          </div>
          {p.say ? <SayBox who={p.say.who} text={p.say.text} pic={p.say.pic} /> : null}
          {kind === "explore" && open && !cfg ? <DrawOnce key={open.id} d={fill(kind, open.d, dr.ctx)} c={dr.ctx} /> : null}
        </>
      ) : null}
    </Pv>
  );
}

/** 탐색 표 "한 번 뽑아 보기" — 이 화면에서만 흉내(아무에게도 안 줘요) */
function DrawOnce({ d, c }: { d: Raw; c: ListCtx }) {
  const [got, setGot] = useState("");
  const byTz = d.byTz === true && c.tz.length > 0;
  return (
    <div className={gm.sim} data-testid="pv-draw">
      {(byTz ? c.tz.map((n, i) => [LK.pv.drawTz(n), i] as const) : [[LK.pv.draw, null] as const]).map(([n, tz]) => (
        <Button key={n} onClick={() => setGot(drawOnce(d, tz, c))}>
          {n}
        </Button>
      ))}
      <p aria-live="polite">{got || LK.pv.sim}</p>
    </div>
  );
}
