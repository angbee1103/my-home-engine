"use client";

/**
 * 페어의 공개 범위 칸(+ 비밀번호) — 바로 편집(숨은 칸)과 페어틀 편집 줄이 같이 써요(2026-12-07
 * "화면 효과 · 공개 범위는 숨은 칸(기본형)에서만 바꿀 수 있던데 → 페어틀에서도").
 *
 * - 고를 수 있는 것은 게시판이 허락한 것만(can `post.vis_choice` — 못 고르는 칸은 흐림).
 * - "비밀번호"는 비밀번호를 POSTPW_MIN자 이상 쓰고 칸을 벗어나거나 Enter를 누르면 저장돼요.
 * - 비공개면 "쓴 사람과 홈 주인에게만" 한 줄.
 */

import { useState } from "react";
import { useToast } from "@/components/common/toast/ToastProvider";
import { isOk } from "@/lib/auth/can";
import { VISIBILITY, type Visibility } from "@/lib/config/keys";
import { POSTPW_MIN } from "@/lib/config/limits";
import type { BoardItem, PostDetail } from "@/lib/data";
import { postTargetOf } from "@/lib/data/targets";
import { useCan } from "@/lib/data/useDoor";
import { visLabel } from "@/lib/text/labels";
import { EDIT } from "@/lib/text/pair";
import type { PairEditApi } from "./usePairEdit";
import styles from "./edit.module.css";

export function PairVisField({ board, post, ed, disabled, grow }: { board: BoardItem; post: PostDetail; ed: PairEditApi; disabled?: boolean; grow?: boolean }) {
  const ask = useCan();
  const toast = useToast();
  const [pw, setPw] = useState("");
  const [pwWant, setPwWant] = useState(false);
  const vis = ed.value.vis;
  const showPw = vis === "password" || pwWant;

  async function changeVis(v: Visibility) {
    if (v === "password") {
      setPwWant(true); // 비밀번호를 다 쓰면 저장돼요
      return;
    }
    setPwWant(false);
    setPw("");
    if (v !== vis && !(await ed.setVis(v))) toast.show(EDIT.notMine);
  }
  async function savePw() {
    if (pw.length < POSTPW_MIN) return;
    if (await ed.setVis("password", pw)) {
      setPwWant(false);
      setPw("");
    }
  }

  const visOpts = VISIBILITY.map((v) => ({ v, ok: isOk(ask("post.vis_choice", { board: postTargetOf(post, board).board, vis: v })) }));
  return (
    <>
      <div className={[styles.barRow, styles.visRow].join(" ")}>
        <label className={styles.sel} style={{ flex: grow ? 1 : undefined }}>
          {EDIT.vis}
          <select aria-label={EDIT.vis} value={showPw ? "password" : vis} onChange={(e) => void changeVis(e.target.value as Visibility)} disabled={disabled} data-testid="pair-vis">
            {visOpts.map((o) => (
              <option key={o.v} value={o.v} disabled={!o.ok}>
                {visLabel(o.v, board.view)}
              </option>
            ))}
          </select>
        </label>
        {showPw && (
          <input
            type="password"
            className={styles.pw}
            placeholder={vis === "password" && !pwWant ? EDIT.pw : EDIT.pwNeed(POSTPW_MIN)}
            aria-label={EDIT.pwAria}
            value={pw}
            autoComplete="new-password"
            onChange={(e) => setPw(e.target.value)}
            onBlur={() => void savePw()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void savePw();
              }
            }}
          />
        )}
      </div>
      {vis === "private" && !pwWant && <span className={styles.note}>{EDIT.privateNote}</span>}
    </>
  );
}
