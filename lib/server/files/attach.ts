import "server-only";
import { IMG_TYPES } from "@/lib/config/limits";
import type { Tx } from "../db";
import type { Store } from "../storage";
import { allKeys, fileKey, type FileState } from "./keys";

/**
 * 올린 파일을 붙이는 길(X1-15 · D8 3-1 · D10-B5) — 쓰기 문이 거래 안에서 불러요(쓰기 문은 서버 그대로 읽어요).
 *
 * 붙일 수 있는 파일 = **이미 그 자리의 것** 또는 **내가 올린 떠도는 파일(temp)** 뿐이에요.
 * 남이 올린 것 · 글에 붙은 사진 · 다른 게시판의 꾸밈 · 올리는 중인 파일은 거절(D7 S17 · Z20).
 *
 * 꾸밈 그림(decor)은 **공개 통**에 둬요(D8 3-1). 그래서 떠도는 파일(비공개 통)을 꾸밈으로 붙일 때 저장소 안에서 공개 통으로 베끼고,
 * 저장이 끝난 뒤 비공개 통의 것을 지워요. 베끼기가 실패하면 줄을 안 바꿔요(오류 → 거래가 없던 일).
 * 거래가 없던 일이 되면 공개 통에 베낀 것만 남는데, 줄이 없는 파일은 날마다 도는 정리(B14)가 지워요.
 */

type Raw = Record<string, unknown>;
export type LooseFile = { id: string; state: FileState; type: string; variants: string[]; owner_id: string | null; board_id: string | null };

const IMAGE: readonly string[] = IMG_TYPES;

/** 붙이려는 파일을 잠그고 읽어요(둘이 같은 파일을 동시에 붙이지 못하게) */
export async function lockFile(tx: Tx, id: string): Promise<LooseFile | null> {
  const [r] = (await tx`select id, state, type, variants, owner_id, board_id from app.files where id = ${id} for update`) as unknown as Raw[];
  return r ? { id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [], owner_id: (r.owner_id as string | null) ?? null, board_id: (r.board_id as string | null) ?? null } : null;
}

export type DecorPick = { keep: string | null; adopt: LooseFile | null } | null;

/**
 * 게시판 꾸밈 그림으로 쓸 수 있나 — 이 게시판의 꾸밈 그림이면 그대로(keep) · 내가 올린 떠도는 그림이면 붙임(adopt) · 아니면 null(거절).
 * 그림 파일만(영상 · 글꼴 · 소리 거절).
 */
export async function pickBoardDecor(tx: Tx, me: string | null, boardId: string, fileId: string): Promise<DecorPick> {
  const f = await lockFile(tx, fileId);
  if (!f || !IMAGE.includes(f.type)) return null;
  if (f.state === "decor" && f.board_id === boardId) return { keep: f.id, adopt: null };
  if (f.state === "temp" && me !== null && f.owner_id === me) return { keep: null, adopt: f };
  return null;
}

/**
 * 떠도는 파일을 이 게시판의 꾸밈 그림으로 — 공개 통으로 베끼고 줄을 바꿔요. 비공개 통의 것은 저장이 끝난 뒤 지워요(afterCommit).
 */
export async function adoptAsBoardDecor(tx: Tx, store: Store, f: LooseFile, boardId: string, afterCommit: (fn: () => Promise<void>) => void): Promise<void> {
  await adoptAsDecor(tx, store, f, boardId, afterCommit);
}

/**
 * 떠도는 파일을 꾸밈 파일로(B10) — 게시판에 붙으면 boardId, 홈 · 테마의 꾸밈(로고 · 아이콘 · 바탕 사진 · 곡 그림 · 글꼴 · 효과음 ·
 * 화면 효과 · 커서 그림)이면 null. 공개 통으로 베끼고 줄을 바꿔요 · 비공개 통의 것은 저장이 끝난 뒤 지워요.
 * 이미 꾸밈이면(같은 거래에서 두 번 붙임) 아무것도 안 해요.
 */
export async function adoptAsDecor(tx: Tx, store: Store, f: LooseFile, boardId: string | null, afterCommit: (fn: () => Promise<void>) => void): Promise<void> {
  if (f.state !== "temp") return;
  for (const v of ["orig", "view", "thumb"] as const) {
    if (!f.variants.includes(v)) continue;
    const from = fileKey(f, v, "temp");
    const to = fileKey(f, v, "decor");
    if (from && to) await store.copy(from, to);
  }
  await tx`update app.files set state = 'decor', board_id = ${boardId}, post_id = null, draft_id = null, widget_id = null where id = ${f.id}`;
  const old = allKeys(f, "temp");
  afterCommit(async () => {
    for (const k of old) await store.remove(k.bucket, [k.key]);
  });
}

/**
 * 떠도는 그림을 위젯에 붙여요(B11 · widget_cfg) — 배너 · 미니갤러리 · 캘린더 달마다 · 테마 위젯 · 브금 판 · 대사 그림은 꾸밈 그림(공개 통),
 * D-day 위젯의 디데이 사진은 비공개 통에 그대로(디데이를 볼 수 있는 사람에게만 주소 — D8 15장 ② · 0005 read_files).
 * 어느 위젯에 붙었는지(widget_id)를 적어 둬요 — 위젯을 영구 삭제할 때 다른 위젯이 안 쓰는 그림만 지우려고(Z32).
 */
export async function adoptAsWidget(tx: Tx, store: Store, f: LooseFile, widgetId: string, state: "decor" | "dday", afterCommit: (fn: () => Promise<void>) => void): Promise<void> {
  if (f.state !== "temp") return;
  if (state === "decor") await adoptAsDecor(tx, store, f, null, afterCommit);
  else await tx`update app.files set state = 'dday', board_id = null, post_id = null, draft_id = null where id = ${f.id}`;
  await tx`update app.files set widget_id = ${widgetId} where id = ${f.id}`;
}

/**
 * 값 검사 함수(lib/data/themeInput.ts)에 넘기는 파일 찾기 — 찾은 줄은 이 거래가 끝날 때까지 붙잡아요(둘이 같은 파일을 동시에 붙이지 못하게).
 * 찾은 줄은 found에 모아 둬요(붙일 때 다시 읽지 않게).
 */
export function fileLookup(tx: Tx, found: Map<string, LooseFile>) {
  return async (id: string) => {
    if (typeof id !== "string" || id.length === 0 || id.length > 120) return null;
    const f = found.get(id) ?? (await lockFile(tx, id));
    if (!f) return null;
    found.set(id, f);
    return { id: f.id, type: f.type, state: f.state, owner_id: f.owner_id };
  };
}

/**
 * 이 게시판의 꾸밈 그림 가운데 지금 쓰지 않는 것을 지워요(꾸밈을 바꿈 · 게시판을 영구 삭제 — 가짜 문 dropBoardDecor와 같은 뜻).
 * 지금 쓰는 폴더 아이콘 그림(F16)은 남겨요. 줄은 바로 · 저장소의 파일은 저장이 끝난 뒤에 지워요.
 */
export async function dropBoardDecor(tx: Tx, store: Store, boardId: string, keep: readonly (string | null)[], afterCommit: (fn: () => Promise<void>) => void): Promise<void> {
  const [b] = (await tx`select icon from app.boards where id = ${boardId}`) as unknown as Raw[];
  const icon = b?.icon && typeof b.icon === "object" && (b.icon as Raw).type === "image" ? ((b.icon as Raw).file as string | undefined) : undefined;
  const spare = [...keep, icon ?? null].filter((x): x is string => !!x);
  const gone = (await tx`
    delete from app.files where state = 'decor' and board_id = ${boardId} and not (id = any(${spare}))
    returning id, state, type, variants`) as unknown as Raw[];
  const keys = gone.flatMap((r) => allKeys({ id: r.id as string, state: r.state as FileState, type: r.type as string, variants: (r.variants as string[]) ?? [] }));
  if (keys.length)
    afterCommit(async () => {
      for (const k of keys) await store.remove(k.bucket, [k.key]);
    });
}
