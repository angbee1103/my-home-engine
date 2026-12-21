"use client";

/**
 * 테마 글꼴 — 다른 글꼴 창(F20 · F5 · F11에서 넘긴 "구글 폰트 · 올린 글꼴을 fontValue에").
 *
 * - 구글 폰트 이름: 영어 글자 · 숫자 · 빈칸만(X1-78 — cleanGoogleName). [쓰기]를 누르면 그 글꼴로 바뀌어요(아직 [저장] 전).
 * - 글꼴 파일(.woff2 · .ttf · UPLOAD_MAX.fontBytes): 문이 진짜 내용을 보고 받아요. 올리면 바로 그 글꼴로.
 *   테마는 손님도 읽어서, 올린 글꼴은 [저장] 때 꾸밈 파일(공개 통)이 돼요.
 * - 창 안의 작은 미리보기는 그 글꼴로 그려요(구글 폰트는 이 기기의 브라우저가 구글에서 받아요 — 확정 2026-12-02).
 */

import { useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { loadFont } from "@/components/common/fonts/useFontFaces";
import { MB, UPLOAD_MAX } from "@/lib/config/limits";
import { cleanGoogleName, fontCss, type FontPick } from "@/lib/media/fonts";
import { ADMIN } from "@/lib/text/admin";
import { uploadFont } from "./upload";
import styles from "./home.module.css";
import ls from "./look.module.css";

const T = ADMIN.look;

export function FontDialog({ open, onClose, title, value, onPick }: { open: boolean; onClose: () => void; title: string; value: FontPick; onPick: (p: FontPick) => void }) {
  const [input, setInput] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function choose(p: FontPick) {
    loadFont(p);
    onPick(p);
  }

  function addGoogle() {
    const g = cleanGoogleName(input);
    if (!g) {
      setErr(T.googleBad);
      return;
    }
    setErr(null);
    setInput("");
    choose({ google: g });
  }

  async function upload(file: File) {
    setErr(null);
    setBusy(true);
    const r = await uploadFont(file);
    setBusy(false);
    if (!r.ok) {
      setErr(r.why === "type" ? T.fileBad : r.why === "big" ? T.fileBig(Math.round(UPLOAD_MAX.fontBytes / MB)) : T.fileFail);
      return;
    }
    choose(r.value);
  }

  const curName = "base" in value ? T.fonts[value.base] : "google" in value ? value.google : value.name;

  return (
    <Dialog open={open} onClose={onClose} title={title} testId="admin-font-dialog" footer={<Button tone="solid" onClick={onClose}>{T.close}</Button>}>
      <div className={ls.fontList}>
        <p className={ls.fontSample} style={{ fontFamily: fontCss(value, "inherit") }}>
          {T.current(curName)} · 가나다 ABC 123
        </p>
        <div className={styles.row}>
          <label className={styles.lab} htmlFor="admin-google">
            {T.googleLab}
          </label>
          <div className={styles.lk}>
            <input
              id="admin-google"
              className={styles.inp}
              style={{ flex: 1, minWidth: 160 }}
              value={input}
              placeholder={T.googlePh}
              aria-invalid={err === T.googleBad || undefined}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addGoogle();
                }
              }}
              data-testid="admin-google-name"
            />
            <Button onClick={addGoogle} data-testid="admin-google-add">
              {T.googleAdd}
            </Button>
          </div>
          <p className={styles.hint}>{T.googleNote}</p>
        </div>
        <div className={styles.row}>
          <p className={styles.lab}>{T.fileLab}</p>
          <div className={styles.lk}>
            <Button disabled={busy} onClick={() => fileRef.current?.click()} data-testid="admin-font-file">
              {T.fileUp}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept=".woff2,.ttf"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
          </div>
          <p className={styles.hint}>{T.fileNote}</p>
        </div>
        {err ? (
          <p className={styles.err} role="alert">
            {err}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}
