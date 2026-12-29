/** 희귀도의 색(시안 11-3 `RHEX` — 열쇠 이름은 lib/world/keys.ts RAR_COLORS) */
import type { RarDef } from "@/lib/world/items";
import type { RarColor } from "@/lib/world/keys";

export const RAR_HEX: Record<RarColor, string> = { gray: "#8d8d8d", green: "#4f9a5b", blue: "#4b7bd1", purple: "#8b5cc4", gold: "#c99a2e" };
export const rarOf = (rars: readonly RarDef[], id: unknown): string => RAR_HEX[rars.find((r) => r.id === id)?.c ?? "gray"];
