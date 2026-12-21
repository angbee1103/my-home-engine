"use client";

/**
 * 댓글 쓰는 칸(시안 2-3 · 2-4 · D4 4-1).
 *
 * - 멤버부터는 내용만. 손님 쪽(손님 · 승인 대기 · 세계 전용 멤버)은 "이름" 칸 + 내용 · 이름 뒤에 "(손님)"이 붙어요.
 *   멤버 닉네임과 같은(닮은) 이름은 문이 막아요(X1-79).
 * - 사진 첨부는 글 설정이 허용일 때 · 로그인한 사람만(D4 11장 5번) — 고르는 순간 올려요(F4 올리기 줄과 같은 길).
 * - 도배(GUEST_FLOOD)에 걸리면 칸 아래 "10분 안에 댓글을 5개 넘게 달아서 10분 동안 쓸 수 없어요."
 * - 서버에 못 닿으면 〈저장하지 못했어요〉 · 쓰던 내용은 그대로(useSaveGuard — F6).
 * - 답글 칸(replyTo가 있을 때)은 누른 댓글 바로 아래에 열리고 바로 쓸 수 있게 초점이 가요 · [취소]로 닫혀요.
 */

import { useRef, useState } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import { useUploader } from "@/components/common/media/useUploader";
import { useSaveGuard } from "@/components/common/toast/useSaveGuard";
import { Icon } from "@/components/icons/Icon";
import type { Role } from "@/lib/config/keys";
import { comment_create } from "@/lib/data";
import type { ImageRef } from "@/lib/media/refs";
import { COMMENT_MAX, GUEST_NAME_MAX, IMG_TYPES } from "@/lib/config/limits";
import { UPLOAD_ERROR_TEXT } from "@/lib/text/media";
import { COMMENT } from "@/lib/text/posting";
import styles from "./comments.module.css";

type Props = {
  postId: string;
  role: Role;
  canPhoto: boolean;
  replyTo: { id: string; name: string } | null;
  onCancelReply: () => void;
  onPosted: () => void;
};

const guestish = (r: Role) => r === "guest" || r === "pending" || r === "world_only";

export function CommentForm({ postId, role, canPhoto, replyTo, onCancelReply, onPosted }: Props) {
  const guard = useSaveGuard();
  const guest = guestish(role);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [photo, setPhoto] = useState<ImageRef | null>(null);
  const [problem, setProblem] = useState("");
  const [flood, setFlood] = useState(false);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const up = useUploader((item) => {
    if (item.result) setPhoto(item.result.ref);
  });
  const upErr = [...up.items].reverse().find((x) => x.status === "error")?.error;

  async function submit() {
    if (busy) return;
    setProblem("");
    if (guest && !name.trim()) return setProblem(COMMENT.nameEmpty);
    if (!body.trim()) return setProblem(COMMENT.bodyEmpty);
    setBusy(true);
    const res = await guard(() => comment_create(postId, { body, ...(guest ? { guest_name: name } : {}), ...(replyTo ? { parent_id: replyTo.id } : {}), ...(photo ? { photo } : {}) }));
    setBusy(false);
    if (!res) return; // 못 닿음 — 알림은 guard가 · 쓰던 내용은 그대로
    if (res.ok) {
      setBody("");
      setPhoto(null);
      up.clear();
      onPosted();
      return;
    }
    if (res.error === "blocked" && res.reason === "flood") return setFlood(true);
    if (res.error === "invalid" && res.fields?.includes("guest_name_taken")) return setProblem(COMMENT.nameTaken);
    // 문이 "빈 칸"과 "너무 김"을 따로 알려 줘요(long — D9 3장 12번 · 백엔드 B6)
    if (res.error === "invalid" && res.fields?.includes("guest_name")) return setProblem(res.long?.includes("guest_name") ? COMMENT.nameLong : COMMENT.nameEmpty);
    if (res.error === "invalid" && res.fields?.includes("body")) return setProblem(res.long?.includes("body") ? COMMENT.bodyLong : COMMENT.bodyEmpty);
    setProblem(COMMENT.failed);
  }

  return (
    <div className={styles.formWrap}>
      <div className={styles.form} data-testid={replyTo ? "reply-form" : "comment-form"}>
        {replyTo && (
          <div className={styles.replying} data-testid="replying">
            <span>{COMMENT.replyLabel(replyTo.name)}</span>
            <button type="button" className={styles.lnk} onClick={onCancelReply}>
              {COMMENT.cancel}
            </button>
          </div>
        )}
        {guest && (
          <label className={styles.nameRow}>
            <span className={styles.soft}>{COMMENT.nameLabel}</span>
            <input className={styles.nameInput} value={name} onChange={(e) => setName(e.target.value)} placeholder={COMMENT.namePlaceholder} maxLength={GUEST_NAME_MAX} autoComplete="nickname" />
          </label>
        )}
        <label className={styles.bodyLabel}>
          <span className="sr-only">{replyTo ? COMMENT.replyLabel(replyTo.name) : COMMENT.writeLabel}</span>
          <textarea
            className={styles.bodyInput}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={replyTo ? COMMENT.replyPlaceholder : COMMENT.placeholder}
            maxLength={COMMENT_MAX}
            disabled={flood}
            autoFocus={!!replyTo}
          />
        </label>
        {(photo || up.busy) && (
          <div className={styles.photoRow}>
            <span className={styles.photoThumb}>{photo ? <CroppedImage img={photo} ratio={1} /> : null}</span>
            {photo && (
              <button type="button" className={styles.lnk} onClick={() => { setPhoto(null); up.clear(); }}>
                {COMMENT.photoRemove}
              </button>
            )}
          </div>
        )}
        <div className={styles.foot}>
          {canPhoto ? (
            <>
              <button type="button" className={styles.sq} aria-label={COMMENT.attach} title={COMMENT.attach} onClick={() => file.current?.click()} disabled={up.busy || !!photo}>
                <Icon name="image" size={18} />
              </button>
              <input
                ref={file}
                type="file"
                accept={IMG_TYPES.join(",")}
                hidden
                onChange={(e) => {
                  if (e.target.files?.length) up.add([e.target.files[0]!]);
                  e.target.value = "";
                }}
              />
            </>
          ) : (
            <span />
          )}
          <button type="button" className={[styles.btn, styles.solid].join(" ")} onClick={() => void submit()} disabled={busy || flood || up.busy}>
            {COMMENT.submit}
          </button>
        </div>
      </div>
      {upErr && !photo && (
        <p className={styles.warn} role="alert">
          {UPLOAD_ERROR_TEXT[upErr]}
        </p>
      )}
      {problem && (
        <p className={styles.warn} role="alert">
          {problem}
        </p>
      )}
      {flood && (
        <p className={styles.flood} role="alert">
          {COMMENT.flood}
        </p>
      )}
      {guest && !replyTo && <p className={styles.note}>{COMMENT.guestNote}</p>}
    </div>
  );
}
