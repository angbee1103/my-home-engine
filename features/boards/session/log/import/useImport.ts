"use client";

/**
 * 로그 가져오기의 손잡이(F14 · 시안 9-5 · 9-6) — 네 단계의 고른 것을 한곳에 들고 있어요(앞 단계로 돌아가도 고친 것이 남아요).
 * 고른 파일과 고친 내용은 **이 화면에만** 있어요(서버 · 기기 저장소로 안 가요 — [가져오기 끝내기]를 누를 때 읽어 낸 줄만 보내요).
 *
 * - new = 새로 가져오기(1단계부터) / fix = 로그 편집(이미 가져온 줄로 3단계부터 — D4 4-7 "가져오기의 3 · 4단계로")
 * - 4단계 줄 고치기는 [되돌리기]로 한 걸음씩 거슬러 가요(LOG_LIMITS.undo · 요청 2026-12-04). 장 제목 · 줄 글을 치는 동안은
 *   한 칸을 고치는 동안이 한 걸음이에요(글자마다가 아니라).
 * - 화자의 [다음 로그에도 기억] = 지금 기억돼 있는가(확정 2026-12-15) — 끄면 바로 파일 값으로 돌아가고 끝낼 때 기억을 지워요.
 * - 처음 보일 모습: 로그 편집이면 저장된 모습 · 새로 가져오면 처음 값 + 내가 이 게시판에 기억해 둔 글 모양.
 */

import { useRef, useState, useMemo } from "react";
import { LOG_LIMITS } from "@/lib/config/limits";
import { LOG_VIEW_0, playDays, type LogRole, type LogSpeaker, type LogType, type LogView } from "@/lib/data/log";
import type { LogDetail } from "@/lib/data/types";
import { buildLines, EDITS_0, editRows, facesByName, fromSaved, speakerDrafts, TIDY_0, type LineEdits, type SpeakerDraft, type Tidy } from "@/lib/log/build";
import { parseLogText } from "@/lib/log/dom";
import { groupsOf, mergeFiles, type GroupPick, type ParsedFile, type RawMsg } from "@/lib/log/raw";

export type Source = "ccfolia" | "roll20" | "paste";
export type Step = 1 | 2 | 3 | 4;

/** 이미 있는 로그 → 가져오기의 줄(로그 편집) */
function savedToRaw(log: LogDetail): { msgs: RawMsg[]; chap: Record<number, string> } {
  const { draft, chap } = fromSaved(log.lines);
  const msgs = draft.map((l): RawMsg => ({ key: l.key, at: l.at, group: l.tab === "chat" ? "[잡담]" : "[본문]", who: l.who, color: null, face: null, kind: l.kind, text: l.text, ...(l.dice ? { dice: l.dice } : {}), ...(l.stat ? { stat: l.stat } : {}) }));
  return { msgs, chap };
}

export function useImport(mode: "new" | "fix", saved: LogDetail | null, known: LogSpeaker[], memory: LogType | null = null) {
  const fixed = useMemo(() => (mode === "fix" && saved ? savedToRaw(saved) : null), [mode, saved]);
  const [step, setStep] = useState<Step>(mode === "fix" ? 3 : 1);
  const [src, setSrc] = useState<Source>(saved?.from ?? "ccfolia");
  const [files, setFiles] = useState<ParsedFile[]>([]);
  const [paste, setPaste] = useState("");
  const [groups, setGroups] = useState<Record<string, GroupPick>>({});
  const [tidy, setTidy] = useState<Tidy>(TIDY_0);
  /** 사람이 바꾼 화자 값(이름마다) — 파일이 바뀌어도 남아요 */
  const [spEdit, setSpEdit] = useState<Record<string, Partial<SpeakerDraft>>>({});
  /** 따로 고른 HTML 파일의 얼굴(이름마다 · data:) — 로그 편집이나 얼굴 없는 파일일 때 */
  const [pickedFaces, setPickedFaces] = useState<Record<string, string>>({});
  const [edits, setEdits] = useState<LineEdits>(fixed ? { ...EDITS_0, chap: fixed.chap } : EDITS_0);
  /** 되돌리기 — 바뀌기 전의 줄 고침들(오래된 것부터) */
  const [past, setPast] = useState<LineEdits[]>([]);
  const group = useRef<string | null>(null);
  const [view, setView] = useState<LogView>(mode === "fix" && saved ? saved.view : { ...LOG_VIEW_0, ...(memory ?? {}) });
  /** 이 글 모양을 이 게시판의 다음 로그에도 — 처음 값 = 기억해 둔 것이 있는가 */
  const [rememberStyle, setRemember] = useState(memory !== null);
  /** 로그 편집에서는 상자를 건드렸을 때만 기억을 바꿔요(옛 로그를 고치다 기억이 덮이지 않게) */
  const [styleTouched, setStyleTouched] = useState(false);
  const [fill, setFill] = useState(mode === "new");

  // 파일 합치기(시각으로 · 겹친 줄 한 번만)
  const merged = useMemo(() => (fixed ? { msgs: fixed.msgs, dupes: [] as number[] } : mergeFiles(files)), [fixed, files]);
  const msgs = merged.msgs;
  const faces = useMemo(() => Object.assign({}, ...files.map((f) => f.faces)) as Record<string, string>, [files]);
  const groupList = useMemo(() => groupsOf(msgs).map((g) => ({ ...g, pick: groups[g.label] ?? g.pick })), [msgs, groups]);
  const picks = useMemo(() => Object.fromEntries(groupList.map((g) => [g.label, g.pick])) as Record<string, GroupPick>, [groupList]);

  // 화자 — 처음 값(저장된 화자 · 기억해 둔 화자 · 짐작) 위에 사람이 바꾼 값. 기억을 끈 캐릭터는 기억한 값 대신 파일 · 짐작 값(plain)
  const base = useMemo(() => speakerDrafts(msgs, faces, known, picks, fixed && saved ? saved.speakers : []), [msgs, faces, known, picks, fixed, saved]);
  const speakers: SpeakerDraft[] = useMemo(
    () =>
      base.list.map((sp) => {
        const e = spEdit[sp.name];
        const off = sp.plain && !(e?.remember ?? sp.remember);
        return { ...sp, ...(off ? sp.plain : {}), fileFace: pickedFaces[sp.name] ?? sp.fileFace, ...e };
      }),
    [base, spEdit, pickedFaces],
  );
  const roles = useMemo(() => Object.fromEntries(speakers.map((sp) => [sp.name, sp.role])) as Record<string, LogRole>, [speakers]);

  const built = useMemo(() => buildLines(msgs, picks, tidy, roles), [msgs, picks, tidy, roles]);
  const rows = useMemo(() => editRows(built.lines, edits), [built, edits]);
  const kept = useMemo(() => rows.filter((r) => !r.del), [rows]);
  const days = useMemo(() => playDays(kept), [kept]);
  const tooLong = kept.length > LOG_LIMITS.lines;

  const setSpeaker = (name: string, p: Partial<SpeakerDraft>) => setSpEdit((o) => ({ ...o, [name]: { ...o[name], ...p } }));
  /** 파일의 얼굴로 바꾸기(이름 → data:) — 되돌리는 함수를 돌려줘요 */
  const applyFaces = (map: Record<string, string>) => {
    const prev = spEdit;
    setSpEdit((o) => {
      const n = { ...o };
      for (const [name, url] of Object.entries(map)) n[name] = { ...n[name], face: null, localFace: url };
      return n;
    });
    return () => setSpEdit(prev);
  };
  /** 줄 고침 바꾸기 — 되돌리기에 한 걸음을 남겨요(같은 칸을 이어 치는 동안 = group이 같으면 한 걸음) */
  const changeEdits = (fn: (e: LineEdits) => LineEdits, g?: string) => {
    const next = fn(edits);
    if (next === edits) return;
    if (!g || g !== group.current) setPast((h) => [...h, edits].slice(-LOG_LIMITS.undo));
    group.current = g ?? null;
    setEdits(next);
  };
  const undo = () => {
    const prev = past[past.length - 1];
    if (!prev) return false;
    setPast((h) => h.slice(0, -1));
    group.current = null;
    setEdits(prev);
    return true;
  };
  const resetEdits = () => {
    setEdits(EDITS_0);
    setPast([]);
    group.current = null;
  };
  const pickSource = (s: Source) => {
    if (s === src) return;
    setSrc(s);
    setFiles([]);
    setPaste("");
    setGroups({});
    resetEdits();
  };
  const addFiles = (more: ParsedFile[]) => setFiles((f) => [...f, ...more].slice(0, LOG_LIMITS.files));
  const removeFile = (i: number) => setFiles((f) => f.filter((_, k) => k !== i));
  const restart = () => {
    setFiles([]);
    setPaste("");
    setGroups({});
    resetEdits();
    setSpEdit({});
    setPickedFaces({});
  };

  return {
    mode,
    step,
    setStep,
    src,
    pickSource,
    files,
    addFiles,
    removeFile,
    restart,
    paste,
    /** 붙여넣은 글 — 바로 읽어요(시각 없음) */
    setPaste: (text: string) => {
      setPaste(text);
      setFiles(text.trim() ? [parseLogText("붙여넣기", new Blob([text]).size, text, "paste")] : []);
    },
    dupes: merged.dupes,
    msgs,
    faces,
    groupList,
    setGroup: (label: string, v: GroupPick) => setGroups((g) => ({ ...g, [label]: v })),
    tidy,
    setTidy: (k: keyof Tidy, v: boolean) => setTidy((t) => ({ ...t, [k]: v })),
    speakers,
    recolored: base.recolored,
    /** 기억해 둔 채로 켜져 있는 캐릭터 수 */
    knownCount: speakers.filter((sp) => sp.known && sp.remember).length,
    setSpeaker,
    /** 기억 모두 끄기 */
    forgetAll: () =>
      setSpEdit((o) => ({ ...o, ...Object.fromEntries(speakers.filter((sp) => sp.remember).map((sp) => [sp.name, { ...o[sp.name], remember: false }])) })),
    /** 이 파일들 안에 있는 얼굴로(한 명 · 여러 명) — 이름마다 쓸 파일 얼굴이 있는 것만 */
    fileFaces: Object.fromEntries(speakers.filter((sp) => sp.fileFace).map((sp) => [sp.name, sp.fileFace!])) as Record<string, string>,
    applyFaces,
    /** 따로 고른 HTML 파일의 얼굴 — 같은 이름의 캐릭터에 입혀요(줄은 안 건드림). 얼굴이 하나도 없으면 null */
    takeFaceFile: (f: ParsedFile): { n: number; undo: () => void } | null => {
      const all = facesByName(f.msgs, f.faces);
      if (!Object.keys(all).length) return null;
      const mine = Object.fromEntries(Object.entries(all).filter(([name]) => speakers.some((sp) => sp.name === name)));
      setPickedFaces((o) => ({ ...o, ...mine }));
      return { n: Object.keys(mine).length, undo: applyFaces(mine) };
    },
    /** 끝낼 때 기억할 캐릭터 — 로그 편집에서는 이번에 손댄 캐릭터만(옛 로그를 고치다 지금 기억이 덮이지 않게) */
    rememberNames: speakers.filter((sp) => sp.remember && (mode === "new" || !!spEdit[sp.name])).map((sp) => sp.name),
    /** 끝낼 때 잊을 캐릭터 — 기억해 둔 것을 끈 것 */
    forgetNames: speakers.filter((sp) => sp.known && !sp.remember).map((sp) => sp.name),
    built,
    rows,
    kept,
    edits,
    changeEdits,
    undo,
    undoLeft: past.length,
    /** 장 제목 · 줄 글 칸에서 나오면 다음 고침은 새 걸음 */
    endGroup: () => {
      group.current = null;
    },
    days,
    tooLong,
    view,
    setView,
    rememberStyle,
    setRememberStyle: (on: boolean) => (setRemember(on), setStyleTouched(true)),
    /** 끝낼 때 보낼 값 — 새로 가져오기는 늘 · 로그 편집은 건드렸을 때만(없으면 그대로) */
    styleToSend: mode === "new" || styleTouched ? rememberStyle : undefined,
    remembered: memory !== null,
    fill,
    setFill,
    hasData: msgs.length > 0,
    from: (fixed ? (saved?.from ?? "paste") : files[0]?.from ?? src) as Source,
  };
}

export type ImportApi = ReturnType<typeof useImport>;
