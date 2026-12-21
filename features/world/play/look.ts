/** 디자인 테마의 모양(시안 themes.css) — 테마 하나가 파일 하나예요. 현대는 기본 모양 그대로(파일 없음) · 색은 세계가 고른 색을 그대로 써요 */
import type { WorldStyle } from "@/lib/world/keys";
import gothic from "./look-gothic.module.css";
import retro from "./look-retro.module.css";
import sf from "./look-sf.module.css";

const LOOKS: Partial<Record<WorldStyle, string>> = { sf: sf.look, gothic: gothic.look, retro: retro.look };
export const lookOf = (s: WorldStyle): string => LOOKS[s] ?? "";
