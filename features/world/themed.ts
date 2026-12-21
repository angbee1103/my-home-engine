import type { CSSProperties } from "react";
import { designVars, type WorldDesign } from "@/lib/world/design";
/** 세계의 색 · 글꼴이 걸리는 칸(class themed와 같이 써요 — 그 안의 공용 버튼도 세계의 색이 돼요) */
export const themedStyle = (d: WorldDesign): CSSProperties => designVars(d) as CSSProperties;
