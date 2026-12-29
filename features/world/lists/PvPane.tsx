"use client";
/** 오른쪽 미리보기(시안 11-3) — 고치는 중 값 그대로, 참여자에게 보일 모습. 내용은 lib/world/lists/preview.ts */
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useDoor } from "@/lib/data/useDoor";
import { w_list_open } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { fill } from "@/lib/world/lists/check";
import { previewCfg, previewOf } from "@/lib/world/lists/preview";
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
  const p = cfg ? previewCfg(kind === "madness" ? "madness" : "item", dr.ctx) : open && open.kind === kind ? previewOf(kind, open.n, fill(kind, open.d, dr.ctx), dr.ctx) : null;
  return (
    <Pv where={p?.where ?? LT.pv.where[kind] ?? ""} testId="list-pv">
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
          {p.say ? <SayBox who={p.say.who} text={p.say.text} /> : null}
        </>
      ) : null}
    </Pv>
  );
}
