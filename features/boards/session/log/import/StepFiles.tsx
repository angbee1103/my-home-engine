"use client";

/**
 * 가져오기 1단계 — 파일 올리기(시안 9-5 · 9-6 ①).
 * 어디서(코코포리아 · Roll20 · 붙여넣기) → 파일 끌어다 놓기 / [파일 고르기] · 올린 파일 목록 · [+ 파일 더 올려 합치기] / 붙여넣기 칸.
 * 파일은 이 브라우저에서 글자로만 읽어요(lib/log/dom.ts) — 밖으로 보내지 않고, 끝낼 때 읽어 낸 줄만 보내요.
 */

import { useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/common/Button";
import { Icon } from "@/components/icons/Icon";
import { LOG_LIMITS, MB } from "@/lib/config/limits";
import { parseLogText } from "@/lib/log/dom";
import type { ParsedFile } from "@/lib/log/raw";
import { shortDate } from "@/lib/text/date";
import { S1 } from "@/lib/text/log";
import { sizeText } from "@/lib/text/media";
import type { ImportApi, Source } from "./useImport";
import s from "./import.module.css";

const ACCEPT = ".html,.htm,.txt,text/html,text/plain";
const range = (f: ParsedFile) => (f.first && f.last ? `${shortDate(f.first)} ~ ${shortDate(f.last)}` : "");

/** 파일 하나를 글자로 읽기(실패하면 까닭 글) */
export async function readOne(file: File): Promise<ParsedFile | string> {
  if (file.size > LOG_LIMITS.fileBytes) return S1.tooBig(file.name, Math.round(LOG_LIMITS.fileBytes / MB));
  let text: string;
  try {
    text = await file.text();
  } catch {
    return S1.notText(file.name);
  }
  // 그림 · 압축 파일 같은 것(널 문자가 많음)은 받지 않아요
  if (/\u0000/.test(text.slice(0, 4096))) return S1.notText(file.name);
  const parsed = parseLogText(file.name, file.size, text);
  return parsed.msgs.length ? parsed : S1.notLog(file.name);
}

export function StepFiles({ api, title }: { api: ImportApi; title: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [errs, setErrs] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const paste = api.src === "paste";

  const take = async (list: FileList | File[]) => {
    const arr = [...list];
    if (!arr.length) return;
    setBusy(true);
    const room = LOG_LIMITS.files - api.files.length;
    const out: ParsedFile[] = [];
    const bad: string[] = [];
    if (arr.length > room) bad.push(S1.tooMany(LOG_LIMITS.files));
    for (const f of arr.slice(0, Math.max(0, room))) {
      const r = await readOne(f);
      if (typeof r === "string") bad.push(r);
      else out.push(r);
    }
    setErrs(bad);
    if (out.length) api.addFiles(out);
    setBusy(false);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    void take(e.dataTransfer.files);
  };

  const faceN = Object.keys(api.faces).length;
  const first = api.files[0];
  return (
    <div className={s.stepBody}>
      <div>
        <h3>{S1.head}</h3>
        <p className={s.help}>{S1.help}</p>
      </div>
      <div className={s.cards} role="group" aria-label={S1.head}>
        {(Object.keys(S1.cards) as Source[]).map((k) => (
          <button key={k} type="button" aria-pressed={api.src === k} onClick={() => api.pickSource(k)}>
            <b>{S1.cards[k].t}</b>
            <span>{S1.cards[k].d}</span>
          </button>
        ))}
      </div>

      {paste ? (
        <div>
          <label className={s.lb} htmlFor="log-paste">
            {S1.paste}
          </label>
          <textarea id="log-paste" className={s.paste} aria-label={S1.pasteLabel} placeholder={S1.pastePh} value={api.paste} onChange={(e) => api.setPaste(e.target.value)} />
          {api.hasData && <div className={s.warn}>{S1.pasteNoTime}</div>}
        </div>
      ) : (
        <>
          <div className={s.drop} data-over={over || undefined} onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)} onDrop={onDrop}>
            <b>{S1.drop}</b>
            <span className={s.help}>{S1.dropHelp}</span>
            <Button tone="solid" onClick={() => input.current?.click()} disabled={busy}>
              {S1.pick}
            </Button>
            <input ref={input} type="file" accept={ACCEPT} multiple hidden onChange={(e) => (void take(e.target.files ?? []), (e.target.value = ""))} />
          </div>
          {api.files.length > 0 ? (
            <div className={s.fileList}>
              <span className={s.lb}>{S1.files}</span>
              {api.files.map((f, i) => (
                <div key={`${f.name}-${i}`} className={s.fl}>
                  <div className={s.flName}>
                    <b>{f.name}</b>
                    <span>{S1.meta(sizeText(f.bytes), f.msgs.length, range(f))}</span>
                  </div>
                  <span className={s.flSt}>{i > 0 && api.dupes[i] ? S1.dupes(api.dupes[i]!) : S1.read}</span>
                  <button type="button" className={s.x} aria-label={`${S1.remove} · ${f.name}`} onClick={() => api.removeFile(i)}>
                    <Icon name="close" size={14} />
                  </button>
                </div>
              ))}
              {first && <div className={s.okb}>{S1.found(first.from === "roll20" ? "Roll20" : first.from === "ccfolia" ? "코코포리아" : "글", faceN) + (first.from === "roll20" ? ` · ${S1.noFaces}` : "")}</div>}
              {api.files.length < LOG_LIMITS.files && (
                <div className={s.row2}>
                  <Button onClick={() => input.current?.click()} disabled={busy}>
                    {S1.more}
                  </Button>
                  <span className={s.help}>{S1.moreHelp}</span>
                </div>
              )}
            </div>
          ) : (
            <p className={s.help}>{S1.none}</p>
          )}
        </>
      )}
      {errs.length > 0 && (
        <div className={s.bad} role="alert">
          {errs.map((e) => (
            <p key={e}>{e}</p>
          ))}
        </div>
      )}
      <div>
        <span className={s.lb}>{S1.session}</span>
        <p className={s.sessionName}>{title}</p>
        <p className={s.help}>{S1.sessionNote}</p>
      </div>
    </div>
  );
}
