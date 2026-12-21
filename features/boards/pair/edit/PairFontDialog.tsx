"use client";

/**
 * 페어 글꼴 창(시안 5-15 · 5-16 · 5-3 [글꼴] · D4 4-4) — 바로 편집과 페어틀 편집(F12)이 같이 써요.
 *
 * - 탭 "이름·제목" / "본문": 지금 보고 있는 페어틀 테마의 글꼴(틀마다 따로 저장 — D5 7-5).
 *   목록 카드의 [이름 폰트]에서 열면 탭 없이 이름 폰트 하나(scope = "card").
 * - 목록: 테마 기본 + 시안의 여덟(FONT_PRESETS) + 이 페어가 쓰는 글꼴 · 이번에 더한 글꼴.
 * - [추가]: 구글 폰트 이름(영어 글자 · 숫자 · 빈칸만 — X1-78)을 더하고 바로 골라요.
 * - [글꼴 파일 올리기]: .woff2 · .ttf(FONT_TYPES · UPLOAD_MAX.fontBytes) — 문이 진짜 내용을 보고 받아요. 올리면 바로 골라요.
 * 고르는 순간 바뀌어요(값을 돌려주면 부르는 쪽이 저장 — 저절로 저장).
 */

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/common/Button";
import { Dialog } from "@/components/common/Dialog";
import { loadFont } from "@/components/common/fonts/useFontFaces";
import { MB, UPLOAD_MAX } from "@/lib/config/limits";
import { put_file, upload_begin, upload_finish } from "@/lib/data";
import { cleanGoogleName, fontCss, fontFileLabel, fontLabel, FONT_PRESETS, sameFont, type FontPick } from "@/lib/media/fonts";
import { fontMimeOf } from "@/lib/media/sniff";
import { FONT_SHEET } from "@/lib/text/pair";
import styles from "./edit.module.css";

export type FramePick = { name: FontPick | null; body: FontPick | null };

type Props = {
  open: boolean;
  onClose: () => void;
  /** 이 페어가 이미 쓰는 글꼴(목록에 같이 보여요) */
  used: FontPick[];
} & ({ scope: "frame"; value: FramePick; onChange: (v: FramePick) => void } | { scope: "card"; value: FontPick | null; onChange: (v: FontPick | null) => void });


export function PairFontDialog(props: Props) {
  const { open, onClose, used } = props;
  const [tab, setTab] = useState<"name" | "body">("name");
  const [added, setAdded] = useState<FontPick[]>([]);
  const [input, setInput] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const cur = props.scope === "frame" ? props.value[tab] : props.value;
  const extra = [...used, ...added].filter((f, i, all) => !FONT_PRESETS.some((p) => sameFont(p.pick, f)) && all.findIndex((x) => sameFont(x, f)) === i);
  const list: { pick: FontPick | null; name: string; sub: string }[] = [
    { pick: null, name: FONT_SHEET.theme, sub: FONT_SHEET.themeSub },
    ...FONT_PRESETS.map((p) => ({ pick: p.pick, name: p.name, sub: `${p.sub} · ${FONT_SHEET.sample}` })),
    ...extra.map((f) => ({ pick: f, name: "google" in f ? f.google : fontLabel(f), sub: FONT_SHEET.added })),
  ];

  // 창을 열면 목록의 글꼴을 미리 불러요(구글 폰트는 이 기기의 브라우저가 구글에서 받아요 — 확정 2026-12-02)
  useEffect(() => {
    if (!open) return;
    for (const o of list) loadFont(o.pick);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, JSON.stringify(extra)]);

  function choose(pick: FontPick | null) {
    if (props.scope === "frame") props.onChange({ ...props.value, [tab]: pick });
    else props.onChange(pick);
  }

  function addGoogle() {
    const name = cleanGoogleName(input);
    if (!name) {
      setErr(FONT_SHEET.badName);
      return;
    }
    const pick: FontPick = { google: name };
    setErr(null);
    setInput("");
    setAdded((a) => (a.some((x) => sameFont(x, pick)) ? a : [...a, pick]));
    loadFont(pick);
    choose(pick);
  }

  async function upload(file: File) {
    setErr(null);
    const type = fontMimeOf(file.name);
    if (!type) {
      setErr(FONT_SHEET.badFile);
      return;
    }
    if (file.size > UPLOAD_MAX.fontBytes) {
      setErr(FONT_SHEET.tooBig(Math.round(UPLOAD_MAX.fontBytes / MB)));
      return;
    }
    setBusy(true);
    try {
      const t = await upload_begin({ name: file.name, type, bytes: file.size, kind: "font" });
      if (!t.ok) {
        setErr(t.error === "blocked" ? FONT_SHEET.tooBig(Math.round(UPLOAD_MAX.fontBytes / MB)) : FONT_SHEET.badFile);
        return;
      }
      const put = await put_file(t.data.put_url, file);
      if (!put.ok) {
        setErr(FONT_SHEET.uploadFail);
        return;
      }
      const fin = await upload_finish(t.data.upload_id);
      if (!fin.ok || !("file" in fin.data.ref)) {
        setErr(FONT_SHEET.badFile);
        return;
      }
      const pick: FontPick = { file: fin.data.ref.file, name: fontFileLabel(file.name) };
      setAdded((a) => [...a, pick]);
      loadFont(pick);
      choose(pick);
    } catch {
      setErr(FONT_SHEET.uploadFail);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={FONT_SHEET.title} wide testId="pair-font" footer={<Button tone="solid" onClick={onClose}>{FONT_SHEET.close}</Button>}>
      {props.scope === "frame" && (
        <div className={styles.fontTabs} role="tablist" aria-label={FONT_SHEET.title}>
          {(["name", "body"] as const).map((k) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} className={styles.fontTab} onClick={() => setTab(k)}>
              {FONT_SHEET.tabs[k]}
            </button>
          ))}
        </div>
      )}
      <div className={styles.fontList} role="group" aria-label={props.scope === "frame" ? FONT_SHEET.tabs[tab] : FONT_SHEET.title}>
        {list.map((o, i) => (
          <button key={i} type="button" className={styles.fontOpt} aria-pressed={sameFont(cur, o.pick)} style={{ fontFamily: fontCss(o.pick, tab === "name" ? "var(--font-title)" : "inherit") }} onClick={() => choose(o.pick)}>
            {o.name}
            <small>{o.sub}</small>
          </button>
        ))}
      </div>
      <div className={styles.fontAdd}>
        <input
          type="text"
          value={input}
          onChange={(e) => {
            setInput(e.target.value);
            setErr(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              addGoogle();
            }
          }}
          placeholder={FONT_SHEET.googlePh}
          aria-label={FONT_SHEET.googleAria}
          aria-invalid={err === FONT_SHEET.badName || undefined}
          className={styles.fontInput}
        />
        <Button onClick={addGoogle}>{FONT_SHEET.add}</Button>
      </div>
      <div>
        <Button onClick={() => fileRef.current?.click()} disabled={busy}>
          {busy ? FONT_SHEET.uploading : FONT_SHEET.upload}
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
      {err && (
        <p className={styles.err} role="alert">
          {err}
        </p>
      )}
      <p className={styles.hint}>{props.scope === "frame" ? FONT_SHEET.hint : FONT_SHEET.hintCard}</p>
    </Dialog>
  );
}
