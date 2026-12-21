import "server-only";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { APP_NAME_MAX } from "@/lib/config/limits";
import { ALL_ICONS, APPLE_ICON_BG } from "@/lib/shell/engineIcon";
import { appIconImage, appLetter, readHomeLook } from "@/lib/shell/homeLook";
import { FALLBACK_COLORS, onAccent, safeHex } from "@/lib/shell/theme";
import type { Db } from "./db";
import { fileKey, type FileState } from "./files/keys";
import type { Store } from "./storage";

/**
 * 홈 화면 아이콘 · 웹 앱 설명서의 이름(백엔드 B13 · 25 문서 3장 · D9 3장 8번 — 정답지 Z40).
 *
 * 안드로이드(크롬 · 삼성 인터넷)는 웹 앱 설명서(app/manifest.ts)의 이름 · 192px과 512px PNG로 "홈 화면 앱"을 만들어요.
 * 아이폰 · 아이패드는 그전부터 화면이 홈 정보로 정했어요(HomeHead — apple-touch-icon · apple-mobile-web-app-title).
 * 이제 안드로이드도 **홈 정보의 앱 이름 · 홈 화면 아이콘**으로:
 * - 올린 그림 · 로고 그림 = 공개 꾸밈 그림(홈 공개 설정이 가리키는 파일 하나 — 주소로 다른 파일을 고를 길 0)을 정사각으로 잘라 PNG로
 * - 첫 글자 = 대표 테마의 포인트 색 바탕 + 앱 이름(없으면 홈 이름)의 첫 글자(본고딕 굵게 — 아이폰은 테마의 제목 글꼴이라 조금 달라요)
 * - 무엇이든 틀리면 엔진 아이콘 그림(빌드 때 그려 둔 /app-icon/…)으로 넘겨 줘요
 * 누구나 · 쿠키 없음 · 사람마다 다른 것 없음 → CDN이 APP_ICON_CACHE 동안 들고 있어요(우리 서버는 그동안 한 번만 돌아요).
 */

type Raw = Record<string, unknown>;

/** CDN이 들고 있는 시간(초) — 홈 정보를 바꾸면 길어야 이만큼 뒤에 바뀌어요(이미 설치한 아이콘은 기기가 따로 들고 있어요) */
export const APP_ICON_CACHE = { cdnSec: 600, browserSec: 300 } as const;
/** 그리는 법의 판 — 그리는 법이 바뀌면 올려서 아이콘 주소(?v=)를 새로 만들어요(CDN · 기기가 옛 그림을 안 쓰게) */
const ICON_DRAW = 2;
/** 올린 그림을 받을 때의 끝(바이트) — 서버 메모리를 지키려고 */
const ICON_SRC_MAX = 8 * 1024 * 1024;

export type AppIconSize = (typeof ALL_ICONS)[number]["file"];
const sizeOf = (file: string) => ALL_ICONS.find((i) => i.file === file);

const cache = (sec: number) => `public, max-age=${Math.min(sec, APP_ICON_CACHE.browserSec)}, s-maxage=${sec}`;

/** 홈 공개 설정 + 대표 테마의 포인트 색(홈이 준비됐을 때만) */
async function homeLookOf(sql: Db) {
  const [h] = (await sql`
    select h.name, h.logo, h.tab_icon, h.app_name, h.app_icon, app.home_ok() as ready, t.colors
      from app.home_public h left join app.themes t on t.id = h.main_theme limit 1`) as unknown as Raw[];
  if (!h || h.ready !== true) return null;
  const look = readHomeLook({ name: (h.name as string) ?? "", logo: h.logo, tab_icon: h.tab_icon, app_name: h.app_name, app_icon: h.app_icon });
  const ac = safeHex((h.colors as { ac?: unknown } | null)?.ac, FALLBACK_COLORS.ac);
  return { name: (h.name as string) ?? "", look, ac };
}

/**
 * 웹 앱 설명서에 실을 것 — 이름(홈 정보의 앱 이름 · 없으면 홈 이름)과 아이콘의 판(홈 화면 아이콘이 바뀌면 달라지는 여덟 글자).
 * 판은 아이콘 주소 뒤에 붙어요(`?v=…`): 아이콘을 바꾸면 주소가 달라져서 CDN · 브라우저가 들고 있던 옛 그림을 안 써요(길은 이 값을 읽지 않아요).
 * 홈이 준비 전이면 null(엔진 이름 · 엔진 아이콘). **DB에 못 닿으면 오류를 그대로 던져요** — 부르는 쪽(app/manifest.ts)이 정해요.
 */
export async function manifestApp(sql: Db): Promise<{ name: string; iconV: string } | null> {
  const h = await homeLookOf(sql);
  const n = h?.look.app_name.trim();
  if (!h || !n) return null;
  const look = JSON.stringify([ICON_DRAW, appIconImage(h.look), appLetter(h.look.app_name, h.name), h.ac]);
  return { name: [...n].slice(0, APP_NAME_MAX).join(""), iconV: createHash("sha256").update(look).digest("hex").slice(0, 8) };
}

let fonts: { name: string; data: ArrayBuffer; weight: 700; style: "normal" }[] | null = null;
async function letterFonts() {
  if (fonts) return fonts;
  const dir = join(process.cwd(), "node_modules/@fontsource/noto-sans-kr/files");
  const load = async (f: string) => {
    const b = await readFile(join(dir, f));
    return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
  };
  // 한글 묶음 하나에 영어 · 숫자도 들어 있어요(글꼴 묶음을 둘 주면 이름이 같아 하나만 쓰여서 하나로)
  fonts = [{ name: "Noto Sans KR", data: await load("noto-sans-kr-korean-700-normal.woff"), weight: 700, style: "normal" }];
  return fonts;
}

const png = (bytes: Uint8Array) =>
  new Response(bytes as BodyInit, { status: 200, headers: { "Content-Type": "image/png", "Cache-Control": cache(APP_ICON_CACHE.cdnSec), "X-Content-Type-Options": "nosniff" } });
const engine = (file: string) =>
  new Response(null, { status: 307, headers: { Location: `/app-icon/${file}`, "Cache-Control": cache(60), "X-Content-Type-Options": "nosniff" } });

/** 홈 화면 아이콘 하나(PNG) — file = ALL_ICONS의 이름(192.png · 512.png · maskable-512.png · 아이폰 apple-180.png) */
export async function appIconResponse(file: string, deps: { db: () => Db; store: () => Store; log?: (e: unknown) => void }): Promise<Response> {
  const icon = sizeOf(file);
  if (!icon) return new Response(null, { status: 404, headers: { "Cache-Control": cache(60) } });
  try {
    const sql = deps.db();
    const h = await homeLookOf(sql);
    if (!h) return engine(icon.file);
    const inner = Math.round(icon.size * (1 - (icon.purpose === "maskable" ? icon.pad * 2 : 0)));
    const img = appIconImage(h.look);
    if (img && "file" in img) {
      // 홈 공개 설정이 가리키는 꾸밈 그림(공개 통) 하나만 — 다른 파일을 고를 길이 없어요
      const [f] = (await sql`select id, state, type, variants from app.files where id = ${img.file} and state = 'decor'`) as unknown as Raw[];
      const variants = (f?.variants as string[] | undefined) ?? [];
      const at = f ? fileKey({ id: f.id as string, state: f.state as FileState, type: f.type as string }, variants.includes("view") ? "view" : "orig") : null;
      const got = at ? await deps.store().get(at.bucket, at.key, ICON_SRC_MAX) : null;
      if (got) {
        // 올린 그림은 아이콘 칸에 꽉 차게(둥근 모양에 맞춰 기기가 잘라도 빈 곳 · 검은 둘레가 없게) · 투명한 곳은 흰색으로 채워요
        // (2026-12-20 확인: 안드로이드가 가려도 되는 아이콘의 둘레를 검게 보여서 — 둘레를 비우지 않아요)
        const out = await sharp(Buffer.from(got.bytes), { limitInputPixels: 40_000_000 })
          .rotate()
          .resize(icon.size, icon.size, { fit: "cover" })
          .flatten({ background: APPLE_ICON_BG })
          .png()
          .toBuffer();
        return png(out);
      }
    }
    // 첫 글자(올린 그림이 없거나 · 못 받았을 때 — 화면의 HomeHead와 같은 차례)
    const letter = appLetter(h.look.app_name, h.name);
    const r = new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: h.ac, color: onAccent(h.ac), fontFamily: "Noto Sans KR", fontWeight: 700, fontSize: Math.round(inner * 0.51) }}>
          {letter}
        </div>
      ),
      { width: icon.size, height: icon.size, fonts: await letterFonts() },
    );
    return png(new Uint8Array(await r.arrayBuffer()));
  } catch (e) {
    deps.log?.(e);
    return engine(icon.file);
  }
}

