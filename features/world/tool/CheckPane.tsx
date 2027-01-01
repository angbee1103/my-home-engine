"use client";
/** 점검 · 최근 고친 것(시안 11-7 여섯째 칸) — 점검은 누를 때만(목록 · 장소 · 진입을 모두 읽어요). 줄을 누르면 그 편집 화면의 그것으로 */
import { useState } from "react";
import { Button, ButtonLink } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { useDoor } from "@/lib/data/useDoor";
import { ROUTES } from "@/lib/routes";
import { stampText } from "@/lib/text/date";
import { w_tool_check, w_tool_recent } from "@/lib/world/data";
import type { ListKind } from "@/lib/world/keys";
import { TOOL } from "@/lib/world/limits";
import { WT } from "@/lib/world/text";
import { KIND_NAME } from "@/lib/world/textList";
import { TL } from "@/lib/world/textTool";
import type { CheckRow, RecentRow, ToolCheck } from "@/lib/world/tool/form";
import gm from "../gm/gm.module.css";
import world from "../world.module.css";
import { Paged } from "./parts";
import css from "./tool.module.css";

const C = TL.check;
export function CheckPane({ boardId, worldId }: { boardId: string; worldId: string }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [got, setGot] = useState<ToolCheck | null>(null);
  const r = useDoor("w_tool_recent", [worldId], () => w_tool_recent(worldId), true, true);
  const go = async () => {
    setBusy(true);
    const x = await w_tool_check(worldId).catch(() => null);
    setBusy(false);
    if (x?.ok) setGot(x.data);
    else toast.show(WT.failed);
  };
  const to = (x: CheckRow) => (x.at === "list" ? `${ROUTES.worldLists(boardId, worldId)}?kind=${x.kind}&it=${encodeURIComponent(x.id)}` : x.at === "place" ? `${ROUTES.worldPlaces(boardId, worldId)}?it=${encodeURIComponent(x.id)}` : ROUTES.worldBlocks(boardId, worldId, x.id));
  const at = { set: ROUTES.edit(boardId, worldId), list: ROUTES.worldLists(boardId, worldId), place: ROUTES.worldPlaces(boardId, worldId), entry: ROUTES.worldBlocks(boardId, worldId) };
  const empty = got && (["list", "place", "entry"] as const).every((k) => !(got.n[k].bad + got.n[k].ask + got.n[k].draft));
  return (
    <>
      <h3>{C.head}</h3>
      <p className={world.small}>{C.say}</p>
      <Button tone="solid" disabled={busy} onClick={() => void go()} data-testid="check-go">{busy ? C.busy : C.go}</Button>
      {empty ? <p className={gm.strip} role="status">{C.ok}</p> : null}
      {got ? (["list", "place", "entry"] as const).map((k) => {
        const n = got.n[k];
        const all = n.bad + n.ask + n.draft;
        if (!all) return null;
        return (
          <section key={k} data-testid={`check-${k}`}>
            <h3>{C.at[k]} <small>{C.n(n.bad, n.ask, n.draft)}</small></h3>
            <Paged
              items={got.rows.filter((x) => x.at === k)} none=""
              each={(x) => (
                <div key={`${x.kind}${x.id}`} className={css.row}>
                  <span>{x.kind ? `${KIND_NAME[x.kind as ListKind]} · ${x.n}` : x.n}<small>{x.why}</small></span>
                  <em className={gm.mark} data-bad={x.st === "bad" ? "1" : undefined} data-soft={x.st === "draft" ? "1" : undefined}>{C.st[x.st]}</em>
                  <ButtonLink href={to(x)}>{C.see}</ButtonLink>
                </div>
              )}
            />
            {all > TOOL.check ? <p className={world.small}>{C.more(all - TOOL.check)}</p> : null}
          </section>
        );
      }) : null}
      <h3>{C.recent}</h3>
      {r.data?.ok ? <Paged items={r.data.data.map((x, i) => ({ ...x, n: String(i) }))} none={C.recentNone} each={(x) => <div key={x.n} className={css.row} data-testid="recent-row"><span>{whatOf(x)}<small>{[C.rat[x.k] ?? "", x.by ?? TL.log.left, stampText(x.at)].filter(Boolean).join(" · ")}</small></span>{x.k in at ? <ButtonLink href={at[x.k as keyof typeof at]}>{C.see}</ButtonLink> : null}</div>} /> : null}
    </>
  );
}
/** 저장된 글 조각(이름 · flag:이름 · 종류:이름 · cfg:묶음 · 설정 칸의 열쇠) → 사람이 읽는 글 */
export function whatOf(x: Pick<RecentRow, "k" | "what">): string {
  const one = (s: string): string => {
    if (x.k === "set") return (WT.set.field as Record<string, string>)[s] ?? C.cfg;
    if (s.startsWith("cfg:")) return s === "cfg:order" ? C.order : s === "cfg:map" ? C.map : C.cfg;
    if (s.startsWith("flag:")) return C.flag(s.slice(5));
    const at = s.indexOf(":");
    const kind = x.k === "list" && at > 0 ? (KIND_NAME as Record<string, string>)[s.slice(0, at)] : undefined;
    return kind ? `${kind} ${s.slice(at + 1)}` : s;
  };
  const names = [...new Set(x.what.map(one).filter(Boolean))];
  const rest = names.length - C.names;
  return [names.slice(0, C.names).join(" · "), rest > 0 ? C.rest(rest) : ""].filter(Boolean).join(" ");
}
