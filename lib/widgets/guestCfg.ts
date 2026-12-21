/**
 * 위젯 설정 가운데 "주인 쪽이 아닌 사람"(손님 · 멤버 · 맡기기를 끈 공동 작성자)에게 주는 칸 — **보낼 칸 목록(허용 목록)** 방식(F23 가-06).
 *
 * - `keep`: 그대로 줘요(모양 · 글자 · 숫자처럼 무엇도 가리키지 않는 칸).
 * - `clean`: 앨범 글을 가리킬 수 있는 칸 — 가리키면 빼고, 아니면 줘요.
 * - `drop`: 주지 않아요(어느 게시판 · 태그 · 글 · 디데이를 가리키는 칸 — X1-07 · D8 18장 I). 결과(읽을 수 있는 사진 · 디데이)는
 *   widgetContent.ts의 view가 보는 사람 권한으로 따로 붙여 줘요.
 *
 * 세 목록에 없는 칸은 **주지 않아요**. 그래서 위젯 설정에 칸을 새로 더하면 이 표에 적기 전까지는 손님에게 가지 않아요.
 * 시험(tests/unit/guest-cfg.test.ts)이 위젯 12종의 처음 값(X_0)의 모든 칸이 세 목록 가운데 하나에 들어 있는지 봐요.
 * 백엔드의 서버 함수(list_widgets)도 이 표를 그대로 써요.
 */

import type { WidgetKind } from "@/lib/config/keys";

type Rule = { keep: readonly string[]; clean: readonly ("mine" | "disc_img" | "img")[]; drop: readonly string[] };

export const GUEST_CFG: Record<WidgetKind, Rule> = {
  banner: { keep: ["auto", "trans"], clean: [], drop: ["slides"] },
  gallery: { keep: ["src", "ord", "num", "cap_mode", "cap_icon", "tap", "tx"], clean: ["mine"], drop: ["board", "tag"] },
  dday: { keep: ["from1", "fmt", "ann", "auto", "tx"], clean: [], drop: ["show", "photo"] },
  calendar: { keep: ["ws", "hol", "dd", "band", "stk", "ps", "fit", "zoom", "x", "y", "tx"], clean: [], drop: ["board", "tag", "months"] },
  bgm: { keep: ["disc", "disc_look", "rpm", "tx"], clean: ["disc_img"], drop: [] },
  todo: { keep: [], clean: [], drop: ["board"] },
  theme: { keep: ["tx"], clean: [], drop: ["pics"] },
  notice: { keep: ["msgs", "sep", "speed", "dir", "hover_pause", "color", "color_v", "bar_bg", "tape", "rot", "fs", "font"], clean: [], drop: [] },
  links: { keep: ["target", "speed"], clean: [], drop: [] },
  quote: { keep: ["flip", "lines", "ord", "mo", "idle", "bub", "pos", "dur", "color", "cols"], clean: ["img"], drop: [] },
  stickers: { keep: [], clean: [], drop: [] },
  popup: { keep: ["chrome", "fx", "max", "icon", "tx"], clean: [], drop: [] },
};

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const pointsToAlbum = (v: unknown) => isObj(v) && "album_post" in v;

/** 주인 쪽이 아닌 사람에게 줄 위젯 설정 — 표에 없는 종류 · 칸은 모두 빠져요 */
export function guestCfg(kind: string, cfg: Record<string, unknown>): Record<string, unknown> {
  const rule = (GUEST_CFG as Record<string, Rule | undefined>)[kind];
  const out: Record<string, unknown> = {};
  if (!rule) return out;
  for (const k of rule.keep) if (k in cfg) out[k] = cfg[k];
  for (const k of rule.clean) {
    if (!(k in cfg)) continue;
    const v = cfg[k];
    if (k === "mine") {
      // 직접 고른 사진 목록 — 앨범 글을 가리키는 그림만 빼요(읽을 수 있으면 view가 따로 줘요)
      out.mine = Array.isArray(v)
        ? v.map((m) => {
            if (!isObj(m)) return m;
            const o = { ...m };
            if (pointsToAlbum(o.img)) delete o.img;
            return o;
          })
        : v;
    } else if (!pointsToAlbum(v)) out[k] = v;
  }
  return out;
}
