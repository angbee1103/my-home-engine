"use client";
/** 제어판 › 멤버 › 세계형 › 〈제때 오는 알림〉 — 1분 예약이 켜졌나 · 이 홈에 마지막으로 닿은 때(W7-③). 못 켠 홈에서도 알림은 누가 세계를 열 때 가요 */
import { useState } from "react";
import { Button } from "@/components/common/Button";
import { Card } from "@/features/admin/home/parts";
import home from "@/features/admin/home/home.module.css";
import { useDoor } from "@/lib/data/useDoor";
import { stampText } from "@/lib/text/date";
import { w_wake_look } from "@/lib/world/data";
import { WAKE } from "@/lib/world/limits";
import { WKT } from "@/lib/world/textLetter";
import adm from "./admin.module.css";

export function WakeCard() {
  const q = useDoor("w_wake_look", [], w_wake_look, true, true);
  const [now, setNow] = useState(() => Date.now());
  // [다시 확인]을 눌러도 바뀐 것이 없으면 아무 일도 없는 것처럼 보여서, 확인한 때를 적어요(확인 2026-12-24)
  const [ran, setRan] = useState("");
  const w = q.data?.ok ? q.data.data : null;
  if (!w) return null;
  // 끝난 것이 없어도 하루에 한 번은 닿는지 봐요 — 그보다 두 시간 넘게 소식이 없으면 안 닿는 것
  const near = w.hit !== null && now - Date.parse(w.hit) < (WAKE.pingH + 2) * 3_600_000;
  const st = w.st !== "ok" ? w.st : near ? "ok" : w.hit ? "stale" : "wait";
  return (
    <Card title={WKT.card} testId="wake-card">
      <p className={home.hint}>{WKT.hint}</p>
      <p className={adm.sum} role="status" data-testid="wake-st" data-st={st}>
        {WKT.st[st]}
        {w.code ? ` (${w.code})` : ""}
      </p>
      {w.hit ? <p className={home.hint}>{WKT.hit(stampText(w.hit))}</p> : null}
      {st !== "ok" ? <p className={home.hint}>{WKT.still}</p> : null}
      <Button className={adm.run} disabled={q.isFetching} onClick={() => void q.refetch().then((r) => {
          setNow(Date.now());
          setRan(r.data?.ok ? WKT.ran(stampText(new Date().toISOString())) : WKT.ranNo);
        })} data-testid="wake-again">
        {q.isFetching ? WKT.running : WKT.again}
      </Button>
      <p className={home.hint} role="status" data-testid="wake-ran">
        {q.isFetching ? "" : ran}
      </p>
    </Card>
  );
}
