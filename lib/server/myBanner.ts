import "server-only";
import { MY_BANNER_CACHE } from "@/lib/config/limits";
import { MY_BANNER_FILE } from "@/lib/data/stickerInput";
import { readMyBanner } from "@/lib/widgets/f18bCfg";
import type { Db } from "./db";
import { fileUrl, type FileState } from "./files/keys";
import type { Store } from "./storage";

/**
 * 내 배너 그림의 고정 길(D10-B12 · 25 문서 6장 B12 "배너창 '복사되는 코드'의 진짜 그림 주소").
 *
 * 손님이 [코드 복사]로 자기 홈에 거는 `<img src>`는 이 길(`/api/my-banner`)을 가리켜요. 이 길은 **지금의 내 배너 그림**으로 넘겨 줘요(307).
 * - 까닭: 공개 통의 고정 주소(R2_PUBLIC_URL)가 없는 홈은 꾸밈 그림도 잠깐 쓰는 주소(30 ~ 60분)로 나가서, 그 주소를 코드에 넣으면 곧 깨져요.
 *   고정 주소가 있는 홈이라도 주인이 내 배너 그림을 바꾸면 남의 홈에 건 코드가 저절로 새 그림을 따라가요.
 * - 누가: **누구나**(남의 홈에 걸리는 그림이라 로그인과 상관없음). 쿠키를 읽지 않고 쓰지도 않아요. 사람마다 다른 것이 없어요.
 * - 무엇을: 홈 공개 설정의 내 배너 그림 — 그 파일이 **내 배너에 붙은 꾸밈 그림**(state decor · link_banner_id "my")일 때만.
 *   주소로 다른 파일 번호를 고를 수 없어요(인자가 없는 길). 그림이 없거나 · 홈이 준비 전이거나 · 무엇이든 틀리면 404(까닭 0).
 * - 트래픽(24 문서): 넘겨 주는 답을 Vercel CDN이 MY_BANNER_CACHE.cdnSec 동안 들고 있어요 — 남의 홈에서 많이 열려도 우리 서버는
 *   그동안 한 번만 돌아요. 그림 자체는 저장소(R2)가 보내요(Vercel을 안 지나요). 잠깐 쓰는 주소는 남은 수명이 30분 이상이라
 *   CDN이 들고 있는 동안 끝나지 않아요(SIGNED_URL_WINDOW · SIGNED_URL_TTL).
 */

type Raw = Record<string, unknown>;

const cache = (sec: number) => `public, max-age=${Math.min(sec, MY_BANNER_CACHE.browserSec)}, s-maxage=${sec}`;
const notFound = () => new Response(null, { status: 404, headers: { "Cache-Control": cache(MY_BANNER_CACHE.missSec), "X-Content-Type-Options": "nosniff" } });

/** 고정 길의 답 — 지금의 내 배너 그림으로 넘겨 주기(307) 또는 404 */
export async function myBannerResponse(deps: { db: () => Db; store: () => Store; now: Date; log?: (e: unknown) => void }): Promise<Response> {
  try {
    const sql = deps.db();
    const [h] = (await sql`select my_banner, app.home_ok() as ready from app.home_public limit 1`) as unknown as Raw[];
    const my = readMyBanner(h?.my_banner);
    if (h?.ready !== true || !my.img || !("file" in my.img)) return notFound();
    const [f] = (await sql`
      select id, state, type, variants from app.files
       where id = ${my.img.file} and state = 'decor' and link_banner_id = ${MY_BANNER_FILE}`) as unknown as Raw[];
    if (!f) return notFound();
    const url = fileUrl(deps.store(), { id: f.id as string, state: f.state as FileState, type: f.type as string, variants: (f.variants as string[]) ?? [] }, "view", deps.now);
    if (!url || !/^https?:\/\//i.test(url)) return notFound();
    return new Response(null, { status: 307, headers: { Location: url, "Cache-Control": cache(MY_BANNER_CACHE.cdnSec), "X-Content-Type-Options": "nosniff" } });
  } catch (e) {
    deps.log?.(e);
    return notFound();
  }
}
