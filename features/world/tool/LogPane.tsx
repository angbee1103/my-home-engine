"use client";
/** 손댄 기록(시안 11-7 넷째 칸) — 누가 · 언제 · 무엇을 · 왜. 고치거나 지우는 곳은 없어요. [이 값으로 되돌리기]는 바꿀 것에 넣기만 해요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Pager } from "@/components/common/list/Pager";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { useNarrow } from "@/lib/shell/useNarrow";
import { stampText } from "@/lib/text/date";
import { w_tool_char, w_tool_log, w_tool_world } from "@/lib/world/data";
import { TOOL } from "@/lib/world/limits";
import { TL } from "@/lib/world/textTool";
import { CHAR_TOOLS, LOG_FLT, type LogFlt, type ToolBase, type ToolLog } from "@/lib/world/tool/form";
import { useLater } from "../lists/useLater";
import { Segs } from "../set/parts";
import world from "../world.module.css";
import css from "./tool.module.css";
import type { ToolDraft } from "./useToolDraft";
import { worldVals } from "./WorldPane";

const L = TL.log;
export function LogPane({ worldId, b, dr, live }: { worldId: string; b: ToolBase; dr: ToolDraft; /** 지금 고칠 수 있는 세계(진행 중) */ live: boolean }) {
  const narrow = useNarrow();
  const toast = useToast();
  const [flt, setFlt] = useState<LogFlt>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState("");
  const ask = { flt, q: useLater(q.trim()), page, per: narrow ? TOOL.perPhone : TOOL.per };
  const r = useDoor("w_tool_log", [worldId, ask], () => w_tool_log(worldId, ask), true, true);
  const [last, setLast] = useState(r.data);
  if (r.data && r.data !== last) setLast(r.data);
  const got = last?.ok ? last.data : null;
  /** 지금 값을 받아서 "지금 값 → 그때의 값"으로 넣어요 */
  const back = async (x: ToolLog) => {
    const p = x.back!;
    setBusy(x.id);
    const char = b.chars.some((c) => c.id === p.at) && ((CHAR_TOOLS as readonly string[]).includes(p.k) || p.k === "flag" || p.k === "cnt");
    const w = char ? await w_tool_char(worldId, p.at).catch(() => null) : await w_tool_world(worldId).catch(() => null);
    setBusy("");
    // 그 사람이 나갔거나 방이 없어졌으면 되돌릴 곳이 없어요
    const lost = p.at !== "" && !char && !b.rooms.some((o) => o.id === p.at);
    if (!w?.ok || lost) return void toast.show(TL.whys.gone);
    const spot = { k: p.k, at: p.at, x: p.x };
    toast.show(dr.put(spot, "rooms" in w.data ? worldVals(w.data) : w.data.vals, p.to) ? L.backed : TL.same);
  };
  if (!got) return null;
  return (
    <>
      <div className={css.find}>
        <input type="search" className={world.input} value={q} maxLength={TOOL.q} placeholder={L.find} aria-label={L.find} onChange={(e) => (setQ(e.target.value), setPage(1))} data-testid="log-q" />
      </div>
      <Segs label={L.fltOf} items={LOG_FLT.map((k) => [k, L.flt[k]] as const)} value={flt} onPick={(k) => (setFlt(k), setPage(1))} testId="log-flt" />
      {got.rows.length ? (
        <ul className={css.logs}>
          {got.rows.map((x) => (
            <li key={x.id} data-testid="log-row">
              <div>
                <p>{x.text}</p>
                {x.why ? <small>{L.why(x.why)}</small> : null}
                <small>{[x.by ?? L.left, stampText(x.at), x.told ? L.told : ""].filter(Boolean).join(" · ")}</small>
              </div>
              {x.back && live ? <Button disabled={busy === x.id} aria-label={`${x.text} — ${L.back}`} onClick={() => void back(x)} data-testid="log-back">{L.back}</Button> : null}
            </li>
          ))}
        </ul>
      ) : <p className={world.small}>{q || flt !== "all" ? L.noHit : L.none}</p>}
      <Pager page={got.page} pages={got.pages} onGo={setPage} />
      <p className={world.small}>{L.sec}</p>
    </>
  );
}
