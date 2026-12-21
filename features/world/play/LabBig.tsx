"use client";
/**
 * 큰 세계 재기(W5-② · D11-W5-2 2장 ② · 300곳 판은 W5-③-나) — 시험용 홈의 GM 연습 칸 안. 누르면 그 세계에 장소 100곳(또는 300곳) · 방 30개를 놓고
 * 문마다 LAB_BIG.calls번 불러 걸린 시간(진짜 길 Vercel → Supabase)을 표로 보여 줘요. 다시 누르면 놓았던 것을 지워요.
 * 표는 [표 복사]로 그대로 붙여 넣을 수 있어요(숫자만 — 장소 · 방 이름은 안 들어가요).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { useToast } from "@/components/common/toast/ToastProvider";
import { w_entries, w_lab, w_places, w_play, w_press } from "@/lib/world/data";
import { LAB_BIG, LAB_BIG_300_ARG, LAB_BIG_ENTRY } from "@/lib/world/labBig";
import { whyText } from "@/lib/world/text";
import { BT } from "@/lib/world/textBag";
import type { PlayRoom } from "@/lib/world/types";
import bagCss from "./bag.module.css";

const L = BT.lab.big;
type Row = { door: string; ms: number[]; bad: number };

/** 걸린 시간 — 가운데 값 · 가장 빠른 · 가장 느린 */
function stat(ms: readonly number[]): { mid: number; min: number; max: number } {
  const s = [...ms].sort((a, b) => a - b);
  return { mid: s.length ? s[Math.floor(s.length / 2)]! : 0, min: s[0] ?? 0, max: s[s.length - 1] ?? 0 };
}
export function tableText(rows: readonly Row[]): string {
  return [L.cols.join("\t"), ...rows.map((r) => {
    const x = stat(r.ms);
    return [r.door, x.mid, x.min, x.max, r.bad].join("\t");
  })].join("\n");
}

export function LabBig({ world, room, busy, setBusy }: { world: string; room: PlayRoom; busy: boolean; setBusy: (b: boolean) => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [step, setStep] = useState("");
  const time = async (door: string, f: () => Promise<{ ok: boolean } | null>): Promise<Row> => {
    const row: Row = { door, ms: [], bad: 0 };
    for (let i = 0; i < LAB_BIG.calls; i++) {
      setStep(L.step(door, i + 1));
      const t0 = performance.now();
      const r = await f().catch(() => null);
      row.ms.push(Math.round(performance.now() - t0));
      if (!r?.ok) row.bad++;
    }
    return row;
  };
  const run = async (big300: boolean) => {
    setBusy(true);
    setRows(null);
    const r = await w_lab(room.id, "bigworld", big300 ? LAB_BIG_300_ARG : null).catch(() => null);
    if (!r?.ok) {
      setBusy(false);
      return toast.show(whyText(r && !r.ok ? r.reason : undefined, BT.fail));
    }
    if (r.data.n === 0) {
      await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" }).catch(() => undefined);
      setBusy(false);
      return toast.show(L.gone);
    }
    // 지역 하나(바깥 지도에서) · 해금 진입(이 방의 진입 줄에서)
    const out = await w_places(world, room.id, "").catch(() => null);
    const area = out?.ok ? out.data.list.find((p) => p.area)?.id ?? null : null;
    const ent = await w_entries(room.id).catch(() => null);
    const entry = ent?.ok ? (ent.data.gm ?? []).find((e) => e.name === LAB_BIG_ENTRY)?.id ?? null : null;
    const got: Row[] = [];
    got.push(await time(L.doors.play, () => w_play(world)));
    got.push(await time(L.doors.map, () => w_places(world, room.id, "")));
    if (area) got.push(await time(L.doors.area, () => w_places(world, room.id, area)));
    got.push(await time(L.doors.entries, () => w_entries(room.id)));
    if (entry) got.push(await time(L.doors.press, () => w_press(room.id, entry, null, null)));
    setRows(got);
    setStep("");
    await qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === "door" }).catch(() => undefined);
    setBusy(false);
    toast.show(L.did(r.data.n));
  };
  const copy = async () => {
    if (!rows) return;
    const ok = await navigator.clipboard?.writeText(tableText(rows)).then(() => true, () => false);
    toast.show(ok ? L.copied : L.copyFail);
  };
  return (
    <div className={bagCss.labBig} data-testid="lab-big">
      <p>{L.hint}</p>
      <div className={bagCss.acts}>
        <Button data-k="btn" disabled={busy} onClick={() => void run(false)} data-testid="lab-bigworld">
          {L.run}
        </Button>
        <Button data-k="btn" disabled={busy} onClick={() => void run(true)} data-testid="lab-bigworld-300">
          {L.run300}
        </Button>
        {rows ? (
          <Button data-k="btn" onClick={() => void copy()} data-testid="lab-big-copy">
            {L.copy}
          </Button>
        ) : null}
      </div>
      {step ? <p aria-live="polite">{step}</p> : null}
      {rows ? (
        <table className={bagCss.labTable} data-testid="lab-big-table">
          <thead>
            <tr>{L.cols.map((c) => <th key={c}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const x = stat(r.ms);
              return (
                <tr key={r.door}>
                  <td>{r.door}</td>
                  <td>{x.mid}</td>
                  <td>{x.min}</td>
                  <td>{x.max}</td>
                  <td>{r.bad}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </div>
  );
}
