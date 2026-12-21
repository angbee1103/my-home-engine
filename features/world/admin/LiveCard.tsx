"use client";
/** 제어판 › 멤버 › 세계형 › 〈실시간〉 — [실시간 확인] 하나로 값 · 규칙 · 붙기 · 막힘을 진짜로 해 보고 줄마다 알려요(W2-②) */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Card } from "@/features/admin/home/parts";
import home from "@/features/admin/home/home.module.css";
import { w_rt_ping, w_rt_probe } from "@/lib/world/data";
import { LV } from "@/lib/world/textLive";
import adm from "./admin.module.css";
import type { CheckRow } from "./liveCheck";

export function LiveCard() {
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<CheckRow[] | null | "failed" | undefined>(undefined);
  const run = async () => {
    setBusy(true);
    setRows(undefined);
    try {
      const [{ RealtimeClient }, { checkLive }] = await Promise.all([import("@supabase/realtime-js"), import("./liveCheck")]);
      setRows(await checkLive({ probe: w_rt_probe, ping: w_rt_ping }, RealtimeClient));
    } catch {
      setRows("failed");
    }
    setBusy(false);
  };
  const list = Array.isArray(rows) ? rows : null;
  return (
    <Card title={LV.card} testId="live-card">
      <p className={home.hint}>{LV.hint}</p>
      <Button className={adm.run} disabled={busy} onClick={() => void run()} data-testid="live-check">
        {busy ? LV.running : rows === undefined ? LV.run : LV.again}
      </Button>
      <div role="status" data-testid="live-result">
        {rows === null ? <p className={adm.sum}>{LV.off}</p> : null}
        {rows === "failed" ? <p className={adm.sum}>{LV.failed}</p> : null}
        {list ? <p className={adm.sum}>{list.every((r) => r.ok) ? LV.allGood : LV.someBad}</p> : null}
      </div>
      {list ? (
        <ul className={adm.list}>
          {list.map((r) => (
            <li key={r.key} data-testid={`live-${r.key}`} data-ok={String(r.ok)}>
              <span>
                <b>{LV.row[r.key]}</b>
                {r.note ? <small>{r.note}</small> : null}
              </span>
              <span className={adm.mark} data-ok={String(r.ok)}>
                {r.ok === null ? LV.skip : r.ok ? LV.ok : LV.bad}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
