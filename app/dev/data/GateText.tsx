"use client";

import { DoorGate } from "@/components/common/Gate";
import type { Fail } from "@/lib/data/types";

/**
 * 못 들어갈 때 — F2부터는 공통 부품(DoorGate)을 그대로 써요(D4 3-7).
 * 문은 "forbidden"만 알려 주고, 로그인 안내인지 권한 없음인지는 보는 사람에 따라 부품이 골라요.
 */
export function GateText({ error }: { error: Fail["error"] }) {
  return <DoorGate error={error === "forbidden" ? "forbidden" : "notfound"} />;
}
