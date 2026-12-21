"use client";

import { useState } from "react";
import { DoorGate, Gate } from "@/components/common/Gate";
import { get_home } from "@/lib/data";
import { useDoor, useViewer } from "@/lib/data/useDoor";
import type { GateKind } from "@/lib/text/gate";
import { ROLE_LABEL } from "@/lib/text/labels";
import styles from "./parts.module.css";

const KINDS: { key: GateKind; label: string; when: string }[] = [
  { key: "member_only", label: "① 멤버 글", when: "손님이 멤버 공개 글 · \"멤버부터\" 게시판의 주소로" },
  { key: "no_access", label: "② 권한 없는 게시판", when: "멤버가 \"공동 작성자부터\" 게시판의 주소로" },
  { key: "notfound", label: "③ 없는 글", when: "남의 비공개 글 · 지워진 글 · 없는 글(셋이 똑같은 화면)" },
  { key: "world_only", label: "④ 세계 전용 멤버", when: "세계 전용 멤버가 \"멤버부터\" 게시판의 주소로 — [내 세계로]는 V2에서" },
  { key: "admin_login", label: "⑤ 제어판 · 손님", when: "손님이 제어판 주소로" },
  { key: "admin_pending", label: "⑥ 제어판 · 승인 대기", when: "승인 대기가 제어판 주소로 — [신청 취소]를 누르면 묻고 계정을 지워요" },
];

/** 못 들어가는 화면 여섯(D4 3-7) */
export function GatePart() {
  const [mode, setMode] = useState<"auto" | GateKind>("auto");
  const viewer = useViewer();
  const home = useDoor("get_home", [], get_home);
  const role = viewer.data?.ok ? viewer.data.data.role : "guest";
  const joinOpen = home.data?.ok ? home.data.data.join_mode !== "closed" : false;
  const pick = KINDS.find((k) => k.key === mode);

  return (
    <section className={styles.box} aria-labelledby="t-gate">
      <h2 id="t-gate" className={styles.h2}>
        못 들어가는 화면
      </h2>
      <p className={styles.note}>
        &ldquo;보는 사람에 맞게&rdquo;는 권한 없는 게시판 주소로 왔을 때 지금 보는 사람({ROLE_LABEL[role]})에게 나오는 화면이에요. 손님 · 멤버 · 공동
        작성자로 바꿔 보세요. 번호를 누르면 여섯 화면을 하나씩 봐요. 진짜 주소로 열어 보는 것은 &ldquo;가짜 자료 들여다보기 › 주소로 바로 열기&rdquo;에서요.
      </p>
      <div className={styles.seg} role="group" aria-label="어떤 화면">
        <button type="button" aria-pressed={mode === "auto"} onClick={() => setMode("auto")}>
          보는 사람에 맞게
        </button>
        {KINDS.map((k) => (
          <button key={k.key} type="button" aria-pressed={mode === k.key} onClick={() => setMode(k.key)}>
            {k.label}
          </button>
        ))}
      </div>
      <p className={styles.small} style={{ marginTop: 8 }}>
        {pick ? pick.when : "지금 보는 사람이 \"멤버부터\" · \"공동 작성자부터\" 게시판 주소로 왔을 때"}
      </p>
      <div style={{ border: "1px dashed var(--c-line-soft)", marginTop: 8 }}>
        {mode !== "auto" ? (
          <Gate kind={mode} role={role} joinOpen={joinOpen} />
        ) : role === "owner" ? (
          <p className={styles.note} style={{ padding: 16, margin: 0 }} data-testid="gate-none">
            주인은 모든 게시판을 볼 수 있어서 이 화면이 안 나와요(없는 글 주소에서는 ③).
          </p>
        ) : (
          <DoorGate error="forbidden" />
        )}
      </div>
    </section>
  );
}
