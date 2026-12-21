"use client";

/**
 * 공개 범위 고르는 칸(D4 3-5 · 시안 2-5 · 3-3 · 4-3 · 5-15 · 6-5 · 9-1) — 글 올리는 화면마다 같은 4가지 · 같은 순서 · 같은 이름.
 *
 * - 게시판보다 넓은 범위는 줄을 긋고 못 고르게(보이되 막힘 + 까닭 — can("post.vis_choice")).
 *   "멤버부터" 게시판 = 전체 공개를 못 고름 / "공동 작성자부터" 게시판 = 맨 앞 칸이 "공동 작성자만" · 멤버 공개를 못 고름.
 * - 비밀번호를 고르면 바로 아래 "글 비밀번호" 칸. 고칠 때는 칸이 비어 보이고, 비워 두면 지금 비밀번호 그대로예요.
 * - 비공개를 고르면 "비공개 ○○는 쓴 사람과 홈 주인에게만 보여요. 공동 작성자도 못 봐요."
 * - 세션만 처음 값이 멤버 공개이고, 전체 공개를 고르면 안내 한 줄이 떠요(D8 15장 ⑤ 확정).
 * - 바꿀 수 있는 사람은 쓴 사람만이에요(화면이 이 칸을 쓴 사람에게만 보여요 — D2 4-2). 진짜 검사는 문이 한 번 더 해요.
 * - 투두 / 위시에는 이 칸이 없어요(게시판을 따라감).
 *
 * look: radio = 동그라미(포스팅 · 메모 · 세션) / seg = 붙은 버튼(프로필 · 페어)
 */

import { useId, type ReactNode } from "react";
import { VISIBILITY, type Visibility } from "@/lib/config/keys";
import type { BoardTarget } from "@/lib/auth/types";
import type { ListKind } from "@/lib/data/sort";
import { useCan } from "@/lib/data/useDoor";
import { visLabel } from "@/lib/text/labels";
import { reasonText } from "@/lib/text/reasons";
import { SESSION_PUBLIC_NOTE, VIS_FIELD, privateNote } from "@/lib/text/list";
import { useToast } from "./toast/ToastProvider";
import styles from "./visibility.module.css";

export { defaultVis } from "@/lib/data/vis";

type Props = {
  kind: ListKind;
  board: BoardTarget;
  value: Visibility;
  onChange: (v: Visibility) => void;
  /** 글 비밀번호 칸(비밀번호를 골랐을 때만 보여요) */
  password: string;
  onPassword: (pw: string) => void;
  /** edit = 이미 올린 글을 고치는 중 */
  mode?: "new" | "edit";
  /** 고치는 글의 지금 공개 범위(비밀번호 글이면 "비워 두면 그대로") */
  savedVis?: Visibility;
  look?: "radio" | "seg";
  /** 비밀번호 칸의 고칠 곳(문이 invalid: password를 돌려줬을 때) */
  pwError?: string;
  /** 비공개 안내 뒤에 더할 글(프로필 "내 목록에는 …") */
  privateExtra?: ReactNode;
};

export function VisibilityField({ kind, board, value, onChange, password, onPassword, mode = "new", savedVis, look = "radio", pwError, privateExtra }: Props) {
  const ask = useCan();
  const toast = useToast();
  const name = useId();
  const keepPw = mode === "edit" && savedVis === "password";

  return (
    <fieldset className={[styles.field, look === "seg" ? styles.seg : styles.radio].join(" ")} data-testid="vis-field">
      <legend className={styles.legend}>{VIS_FIELD.legend}</legend>
      <div className={styles.options} role="radiogroup" aria-label={VIS_FIELD.legend}>
        {VISIBILITY.map((vis) => {
          const a = ask("post.vis_choice", { board, vis });
          if (a.result === "hidden" || a.result === "notfound") return null;
          const blocked = a.result === "blocked";
          const why = blocked ? reasonText(a.reason, { boardView: board.view }) : "";
          return (
            <label key={vis} className={styles.option} data-blocked={blocked ? "1" : undefined} title={why || undefined}>
              <input
                type="radio"
                name={name}
                value={vis}
                checked={value === vis}
                aria-disabled={blocked ? "true" : undefined}
                aria-describedby={blocked ? `${name}-${vis}-why` : undefined}
                onClick={(e) => {
                  if (!blocked) return;
                  e.preventDefault();
                  toast.show(why);
                }}
                onChange={() => {
                  if (blocked) return toast.show(why);
                  onChange(vis);
                }}
              />
              <span className={styles.name}>{visLabel(vis, board.view)}</span>
              {blocked && (
                <span id={`${name}-${vis}-why`} className="sr-only">
                  {why}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {/* 막힌 칸의 까닭 한 줄(보이되 막힘 — D4 3-8) */}
      {VISIBILITY.some((vis) => ask("post.vis_choice", { board, vis }).result === "blocked") && (
        <p className={styles.note} data-testid="vis-why">
          {reasonText("board_narrower", { boardView: board.view })}
        </p>
      )}

      {value === "password" && (
        <div className={styles.pw}>
          <label className="sr-only" htmlFor={`${name}-pw`}>
            {VIS_FIELD.pwLabelOf(kind)}
          </label>
          <input
            id={`${name}-pw`}
            type="password"
            autoComplete="new-password"
            placeholder={VIS_FIELD.pwLabelOf(kind)}
            value={password}
            aria-invalid={pwError ? "true" : undefined}
            aria-describedby={`${name}-pw-note`}
            onChange={(e) => onPassword(e.target.value)}
          />
          <p id={`${name}-pw-note`} className={pwError ? styles.err : styles.note}>
            {pwError ?? (keepPw ? VIS_FIELD.pwKeep : VIS_FIELD.pwShort)}
          </p>
        </div>
      )}
      {value === "private" && (
        <p className={styles.note} data-testid="vis-private-note">
          {privateNote(kind)}
          {privateExtra && <> {privateExtra}</>}
        </p>
      )}
      {kind === "session" && value === "all" && board.view === "all" && (
        <p className={styles.warn} role="status" data-testid="vis-session-note">
          {SESSION_PUBLIC_NOTE}
        </p>
      )}
    </fieldset>
  );
}
