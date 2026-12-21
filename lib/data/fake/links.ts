/**
 * 가짜 문 — 배너창의 배너 목록 · 내 배너(F18 ② · D3 4장 · 6장 · 8-3 · 9장 · 시안 8-19 · 8-20).
 *
 * 누가 볼 수 있나 / 못 보나
 * - 배너 목록(link_banners) · 내 배너(home_public.my_banner)는 **홈을 보는 누구나** 읽어요(D3 8-3 "배너 링크 — 누구나").
 *   그래서 그림은 직접 올린 꾸밈 그림(공개 통)만 받아요 — 앨범 글 사진은 거절(손님에게 비공개 앨범 사진이 새지 않게 · 테마의 곡 그림과 같은 생각).
 *   배너창 위젯이 꺼내져 있으면 list_widgets가 위젯의 view에 붙여 줘요(widgetContent.ts).
 * - 바꾸기: 배너 걸기 · 고치기 · 순서 · 빼기 · 내 배너 = 주인 · "테마 · 꾸미기"를 맡은 공동 작성자(banner.manage — D3 16장 D).
 *   손님 · 승인 대기 · 세계 전용 멤버 · 멤버 · 맡지 않은 공동 작성자는 거절.
 * - 그림 붙이기(X1-15와 같은 생각): 이 배너에 이미 있던 그림 · 내가 올린 아직 안 붙은 그림(temp → 꾸밈 그림)만. 남이 올린 그림 ·
 *   글 사진 · 다른 배너 · 위젯의 그림 번호를 끼워 넣으면 거절.
 * - 빼기는 휴지통에 가지 않아요(D3 10장 — 화면은 알림이 떠 있는 동안 미뤘다가 이 문을 불러요). 빼면 그 배너의 그림 파일도 지워요.
 * - 테마와 상관없이 모든 테마가 같이 써요(00 문서 10-19 결정).
 */

import { can, isOk } from "@/lib/auth/can";
import { IMG_TYPES, LINK_BANNER_LIMITS } from "@/lib/config/limits";
import { refKey, type ImageRef } from "@/lib/media/refs";
import { checkBannerInput, checkMyBanner, readMyBanner, type MyBanner } from "@/lib/widgets/f18bCfg";
import { MY_BANNER_FILE, bannerItem, byBannerOrd, movedOrder } from "../stickerInput";
import type { Fail, FakeDb, LinkBannerItem, LinkBannerRow, Result } from "../types";
import { deleteBlobs } from "./blobs";
import { FORBIDDEN, NOT_FOUND } from "./read";
import { getDb, mutate } from "./store";
import { currentViewer } from "./targets";

const done = <T>(data: T): Result<T> => ({ ok: true, data: structuredClone(data) });
const invalid = (...fields: string[]): Fail => ({ ok: false, error: "invalid", fields });
const IMAGE_TYPES = IMG_TYPES as readonly string[];
/** 내 배너 그림의 파일 표시(link_banner_id) */
const MY = MY_BANNER_FILE;

function newId(): string {
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return `lb-${crypto.randomUUID()}`;
  } catch {
    /* 예비 길로 */
  }
  return `lb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

const manager = (d: FakeDb) => isOk(can(currentViewer(d), "banner.manage"));

/* ── 읽기(누구나 — 위젯 view가 써요) ─────────────────── */

export function bannerItems(d: FakeDb): LinkBannerItem[] {
  return [...(d.link_banners ?? [])].sort(byBannerOrd).map(bannerItem);
}

export function myBannerOf(d: FakeDb): MyBanner {
  return readMyBanner(d.home_public.my_banner);
}

/* ── 그림 붙이기 ─────────────────────────────────────── */

/**
 * 붙일 수 있는 그림인가 — had(이미 이 배너 · 내 배너의 그림)이면 그대로, 아니면 내가 올린 아직 안 붙은 그림만(→ adopt).
 * 됨이면 { adopt: 새로 붙일 파일 번호 | null }, 안 되면 null.
 */
function checkImg(d: FakeDb, viewerId: string | null, img: ImageRef | null, had: ImageRef | null): { adopt: string | null } | null {
  if (!img) return { adopt: null };
  if (!("file" in img)) return null;
  if (had && refKey(had) === refKey(img)) return { adopt: null };
  const f = d.files.find((x) => x.id === img.file);
  if (!f || !IMAGE_TYPES.includes(f.type) || f.state !== "temp" || viewerId === null || f.owner_id !== viewerId) return null;
  return { adopt: f.id };
}

/** 더는 쓰지 않는 배너 그림 파일 지우기(그 배너 · 내 배너에 붙었던 꾸밈 그림만) */
function dropBannerFiles(db: FakeDb, owner: string, keep: string | null): void {
  const gone = db.files.filter((f) => f.state === "decor" && f.link_banner_id === owner && f.id !== keep).map((f) => f.id);
  if (!gone.length) return;
  db.files = db.files.filter((f) => !gone.includes(f.id));
  void deleteBlobs(gone);
}

function adopt(db: FakeDb, fileId: string | null, owner: string): void {
  if (!fileId) return;
  const f = db.files.find((x) => x.id === fileId);
  if (f) Object.assign(f, { state: "decor", post_id: null, draft_id: null, widget_id: null, link_banner_id: owner });
}

/* ── 배너 걸기 · 고치기 · 순서 · 빼기 ─────────────────── */

/** [+ 배너 걸기] — 이름 · 주소 · 그림(또는 글자 배너) · 바탕색. 맨 아래에 붙어요 */
export async function link_banner_create(raw: unknown): Promise<Result<LinkBannerItem>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  if ((d.link_banners ?? []).length >= LINK_BANNER_LIMITS.banners) return { ok: false, error: "blocked", reason: "banner_full" };
  const input = checkBannerInput(raw);
  if (!input) return invalid("banner");
  const ok = checkImg(d, currentViewer(d).id, input.img, null);
  if (!ok) return invalid("image");
  const row: LinkBannerRow = { id: newId(), ...input, ord: Math.max(0, ...(d.link_banners ?? []).map((b) => b.ord)) + 1, created_at: new Date().toISOString() };
  mutate((db) => {
    db.link_banners = [...(db.link_banners ?? []), row];
    adopt(db, ok.adopt, row.id);
  });
  return done(bannerItems(getDb()).find((b) => b.id === row.id)!);
}

/** 배너 고치기 — 이름 · 주소 · 그림 · 바탕색을 통째로(그림을 바꾸거나 빼면 옛 그림 파일은 지워요) */
export async function link_banner_update(id: unknown, raw: unknown): Promise<Result<LinkBannerItem>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const row = typeof id === "string" ? (d.link_banners ?? []).find((b) => b.id === id) : undefined;
  if (!row) return NOT_FOUND;
  const input = checkBannerInput(raw);
  if (!input) return invalid("banner");
  const ok = checkImg(d, currentViewer(d).id, input.img, row.img);
  if (!ok) return invalid("image");
  mutate((db) => {
    const r = (db.link_banners ?? []).find((b) => b.id === row.id);
    if (!r) return;
    Object.assign(r, input);
    adopt(db, ok.adopt, r.id);
    dropBannerFiles(db, r.id, r.img && "file" in r.img ? r.img.file : null);
  });
  return done(bannerItems(getDb()).find((b) => b.id === row.id)!);
}

/** 순서 한 칸 위 · 아래(↑ ↓ — 시안 8-19) */
export async function link_banner_move(id: unknown, dir: unknown): Promise<Result<LinkBannerItem[]>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  if (dir !== "up" && dir !== "down") return invalid("dir");
  const list = bannerItems(d);
  if (!list.some((b) => b.id === id)) return NOT_FOUND;
  const order = movedOrder(
    list.map((b) => b.id),
    id as string,
    dir,
  );
  if (!order) return done(list);
  mutate((db) => {
    for (const b of db.link_banners ?? []) b.ord = order.indexOf(b.id) + 1;
  });
  return done(bannerItems(getDb()));
}

/** 배너 빼기(휴지통에 가지 않음 · 그림 파일도 지움) — 화면은 알림이 사라질 때 불러요 */
export async function link_banner_delete(id: unknown): Promise<Result<{ count: number }>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  if (typeof id !== "string" || !(d.link_banners ?? []).some((b) => b.id === id)) return NOT_FOUND;
  mutate((db) => {
    db.link_banners = (db.link_banners ?? []).filter((b) => b.id !== id);
    dropBannerFiles(db, id, null);
  });
  return done({ count: 1 });
}

/* ── 내 배너(홈 설정 — 모든 테마가 같이) ─────────────── */

/** 내 배너 통째로 저장 — 보이기 · 그림 · 크기 · 이름 · 복사 단추 글자 */
export async function my_banner_set(raw: unknown): Promise<Result<MyBanner>> {
  const d = getDb();
  if (!manager(d)) return FORBIDDEN;
  const input = checkMyBanner(raw);
  if (!input) return invalid("my_banner");
  const ok = checkImg(d, currentViewer(d).id, input.img, myBannerOf(d).img);
  if (!ok) return invalid("image");
  mutate((db) => {
    db.home_public.my_banner = structuredClone(input);
    adopt(db, ok.adopt, MY);
    dropBannerFiles(db, MY, input.img && "file" in input.img ? input.img.file : null);
  });
  return done(myBannerOf(getDb()));
}
