"use client";

import { useState } from "react";
import { VisibilityField, defaultVis } from "@/components/common/VisibilityField";
import type { Visibility } from "@/lib/config/keys";
import { list_boards, type BoardItem } from "@/lib/data";
import type { ListKind } from "@/lib/data/sort";
import { boardTargetOf } from "@/lib/data/targets";
import { useDoor } from "@/lib/data/useDoor";
import { visLabel } from "@/lib/text/labels";
import styles from "./check.module.css";

const VIEW_TEXT = { all: "누구나 봐요", member: "멤버부터 봐요", co: "공동 작성자부터 봐요" } as const;

/** 공개 범위 칸 — 게시판의 "볼 수 있는 사람"에 따라 칸이 어떻게 바뀌는지 봐요(투두는 칸이 없어요) */
export function VisPart() {
  const boards = useDoor("list_boards", [], list_boards);
  const list = (boards.data?.ok ? boards.data.data : []).filter((b) => b.t === "board" && b.kind !== "todo");
  const [id, setId] = useState<string | null>(null);
  const b = list.find((x) => x.id === id) ?? list[0];

  return (
    <div className={styles.stack}>
      <div className={styles.row} role="group" aria-label="게시판 고르기">
        {list.map((x) => (
          <button key={x.id} type="button" className={styles.pick} aria-pressed={x.id === b?.id} onClick={() => setId(x.id)}>
            {x.name}
          </button>
        ))}
      </div>
      <p className={styles.note}>
        사진첩은 멤버부터 · 작업실은 공동 작성자부터 보는 게시판이에요(볼 수 있는 사람만 위 줄에 나와요). 세션은 처음 값이 멤버 공개예요. 투두 / 위시에는 이 칸이 없어요.
      </p>
      {b && <VisDemo key={b.id} board={b} />}
    </div>
  );
}

function VisDemo({ board }: { board: BoardItem }) {
  const kind = (board.kind ?? "posting") as ListKind;
  const bt = boardTargetOf(board);
  const [mode, setMode] = useState<"new" | "edit">("new");
  const [vis, setVis] = useState<Visibility>(defaultVis(kind, board.view));
  const [pw, setPw] = useState("");

  return (
    <section className={styles.box} aria-labelledby="vis-demo">
      <h2 id="vis-demo" className={styles.h2}>
        {board.name} · {VIEW_TEXT[board.view]}
      </h2>
      <div className={styles.row} role="group" aria-label="쓰는 상태">
        <button type="button" className={styles.pick} aria-pressed={mode === "new"} onClick={() => setMode("new")}>
          새로 쓰기
        </button>
        <button type="button" className={styles.pick} aria-pressed={mode === "edit"} onClick={() => setMode("edit")}>
          비밀번호 글을 고치는 중
        </button>
      </div>
      <VisibilityField
        kind={kind}
        board={bt}
        value={vis}
        onChange={setVis}
        password={pw}
        onPassword={setPw}
        mode={mode}
        savedVis={mode === "edit" ? "password" : undefined}
        look={kind === "card" || kind === "pair" ? "seg" : "radio"}
      />
      <p className={styles.note} data-testid="vis-value">
        고른 값: {visLabel(vis, board.view)}
        {vis === "password" && ` · 비밀번호 ${pw ? `${[...pw].length}자` : mode === "edit" ? "그대로" : "아직 없음"}`}
      </p>
    </section>
  );
}
