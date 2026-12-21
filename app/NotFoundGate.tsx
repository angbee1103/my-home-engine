"use client";

import { Gate } from "@/components/common/Gate";
import { useDocTitle } from "@/lib/shell/title";

/** 없는 주소의 화면 — 누구에게나 같아요(보는 사람을 묻지 않아요) */
export function NotFoundGate() {
  useDocTitle(null);
  return (
    <main>
      <Gate kind="notfound" role="guest" joinOpen={false} />
    </main>
  );
}
