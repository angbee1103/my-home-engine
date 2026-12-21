"use client";

/**
 * 제어판 › 바탕 · 효과 › 클릭 효과음(F20 · 시안 12-1 · 21 문서 · D4 6장 "제어판의 소리 고르기").
 *
 * - 고르면 한 번 들려줘요 · [들어 보기]. 기본 소리 10개(코드 소리 다섯 + 녹음 소리 다섯 — 엔진에 들어 있음) + 내 음원.
 * - 내 음원: mp3 · ogg · 1초 안팎 · 200KB(SFX_FILE). 브라우저가 소리를 풀어 길이를 먼저 보고, 문이 진짜 내용을 한 번 더 봐요.
 *   올리면 소리가 "내 음원"으로 바뀌어요(아직 [저장] 전). [내 음원 빼기] = 파일을 빼고 소리가 "내 음원"이었으면 "없음".
 * - 이 기기에서 클릭 효과음을 꺼 두었어도 여기서는 들려줘요(고르는 자리라서).
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { useImageUrl } from "@/components/common/media/useImageUrl";
import { useToast } from "@/components/common/toast/ToastProvider";
import { SFX_KEYS, type SfxKey } from "@/lib/config/keys";
import { SFX_FILE } from "@/lib/config/limits";
import { playSfx } from "@/lib/shell/sfx";
import { ADMIN, SFX_LABELS } from "@/lib/text/admin";
import { useAdminDraft } from "../draft";
import { Card, Segs } from "./parts";
import { uploadSfx } from "./upload";
import styles from "./home.module.css";

const T = ADMIN.wall;

export function SfxCard({ className, line }: { className?: string; line: string }) {
  const d = useAdminDraft();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const th = d.theme(d.edId);
  const mine = useImageUrl(th?.sfx_file ?? null);
  const mineUrl = mine.status === "ok" ? mine.image.url : null;
  if (!th) return null;
  const set = (p: { sfx?: SfxKey; sfx_file?: typeof th.sfx_file }) => d.setTheme(d.edId, p);
  const keys = SFX_KEYS.filter((k) => k !== "custom" || th.sfx_file);
  const play = (k: SfxKey) => {
    if (k === "none") return;
    if (!playSfx(k, undefined, mineUrl)) toast.show(T.sfxNoAudio);
  };

  return (
    <Card title={T.sfxCard} className={className} testId="admin-sfx">
      <p className={styles.hint} style={{ marginBottom: 10 }}>
        {T.sfxHint(line)}
      </p>
      <div className={styles.row} style={{ marginBottom: 10 }}>
        <Segs
          label={T.sfxCard}
          items={keys.map((k) => [k, SFX_LABELS[k] ?? k] as [SfxKey, string])}
          value={th.sfx}
          onPick={(k) => {
            set({ sfx: k });
            play(k);
          }}
          testId="admin-sfx-keys"
        />
      </div>
      <div className={styles.lk}>
        <Button className={styles.btnSm} disabled={th.sfx === "none"} onClick={() => play(th.sfx)} data-testid="admin-sfx-try">
          {T.sfxTry}
        </Button>
        <Button className={styles.btnSm} disabled={busy} onClick={() => fileRef.current?.click()} data-testid="admin-sfx-up">
          {th.sfx_file ? T.sfxChange : T.sfxUp}
        </Button>
        {th.sfx_file ? (
          <Button
            className={styles.btnSm}
            onClick={() => {
              set({ sfx_file: null, ...(th.sfx === "custom" ? { sfx: "none" as SfxKey } : {}) });
              toast.show(T.sfxRemoved);
            }}
            data-testid="admin-sfx-del"
          >
            {T.sfxDel}
          </Button>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept=".mp3,.ogg,.oga,audio/mpeg,audio/ogg"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            setBusy(true);
            const r = await uploadSfx(f);
            setBusy(false);
            if (!r.ok) {
              toast.show(r.why === "type" ? T.sfxBad : r.why === "big" ? T.sfxBig : r.why === "long" ? T.sfxLong(SFX_FILE.maxSeconds) : T.sfxFail);
              return;
            }
            set({ sfx_file: { file: r.value.file }, sfx: "custom" });
            toast.show(T.sfxUploaded(f.name, r.value.sec.toFixed(1), Math.max(1, Math.round(f.size / 1024))));
          }}
        />
      </div>
      <p className={styles.hint} style={{ marginTop: 8 }}>
        {T.sfxNote}
      </p>
    </Card>
  );
}
