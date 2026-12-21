"use client";

/**
 * 페어틀 편집 중에 여러 틀이 같이 쓰는 고치기(시안 5-3 ~ 5-8 — 같이 쓰는 칸은 모든 틀이 같은 값을 고쳐요 · D5 7-5).
 * 캐릭터 더하기 · 빼기(PAIR_CHARS — 빼면 그 캐릭터의 칸 · 관계 줄 · 명대사 · 평가 · RPG 칸 · 대화 줄도 같이 빠져요) · 관계 줄 · 그림 넣기 창 열기.
 */

import { PAIR_CHARS, PAIR_LIMITS, TAG_MAX } from "@/lib/config/limits";
import {
  CHAR_KEYS,
  charDefaults,
  charName,
  PAIR_RATIO,
  type CharKey,
  type PairChar,
  type PairData,
} from "@/lib/data/pair";
import { dropCharFrames2 } from "@/lib/data/pairFrames2";
import { PAIRTAB } from "@/lib/text/pair";
import { useToast } from "@/components/common/toast/ToastProvider";
import { removeCharWithUndo } from "../edit/charUndo";
import type { FrameCtx } from "./types";

export function useFrameEdit(ctx: FrameCtx) {
  const { pair: p, setPair } = ctx;
  const toast = useToast();
  const keys = p.chars.map((c) => c.key);
  const nextKey = (k: CharKey) => keys[(keys.indexOf(k) + 1) % keys.length]!;
  const setChar = (key: CharKey, patch: Partial<PairChar>) =>
    setPair((x) => ({
      ...x,
      chars: x.chars.map((c) => (c.key === key ? { ...c, ...patch } : c)),
    }));

  return {
    keys,
    nextKey,
    setChar,
    /** 같이 쓰는 칸 몇 개를 바로 고침 */
    patch: (patch: Partial<PairData>) => setPair((x) => ({ ...x, ...patch })),
    byKey: (k: CharKey) => p.chars.find((c) => c.key === k) ?? p.chars[0]!,
    nameOf: (k: CharKey) => {
      const c = p.chars.find((x) => x.key === k);
      return c ? charName(c) : `캐릭터 ${k}`;
    },
    canAdd: p.chars.length < PAIR_CHARS.max,
    canRemove: p.chars.length > PAIR_CHARS.min,
    addChar: () => {
      const k = CHAR_KEYS.find((x) => !keys.includes(x));
      if (!k || p.chars.length >= PAIR_CHARS.max) return;
      setPair((x) => ({ ...x, chars: [...x.chars, charDefaults(k)] }));
    },
    removeChar: (k: CharKey) => {
      if (p.chars.length <= PAIR_CHARS.min) return;
      // 뺀 뒤 [되돌리기]로 다시 가져와요(고침 2026-12-03)
      removeCharWithUndo(setPair, toast, k, (x) => {
        const stream = x.by_frame.stream;
        const rest = x.chars.filter((c) => c.key !== k).map((c) => c.key);
        // 그 캐릭터의 명대사(스트리밍) · 평가(스토어) · RPG 칸 · 대화 줄 · 말풍선 색(메신저)도 같이 빠져요(D5 7-5)
        const by = dropCharFrames2(x.by_frame, k, rest);
        return {
          ...x,
          chars: x.chars.filter((c) => c.key !== k),
          rels: x.rels.filter((r) => r.a !== k && r.b !== k),
          by_frame: stream
            ? {
                ...by,
                stream: {
                  ...stream,
                  quotes: stream.quotes.filter((q) => q.who !== k),
                },
              }
            : by,
        };
      });
    },
    setFeat: (k: CharKey, i: number, v: string) =>
      setPair((x) => ({
        ...x,
        chars: x.chars.map((c) =>
          c.key === k
            ? { ...c, feats: c.feats.map((f, j) => (j === i ? v : f)) }
            : c,
        ),
      })),
    addFeat: (k: CharKey) =>
      setPair((x) => ({
        ...x,
        chars: x.chars.map((c) =>
          c.key === k && c.feats.length < PAIR_LIMITS.feats
            ? { ...c, feats: [...c.feats, ""] }
            : c,
        ),
      })),
    removeFeat: (k: CharKey, i: number) =>
      setPair((x) => ({
        ...x,
        chars: x.chars.map((c) =>
          c.key === k ? { ...c, feats: c.feats.filter((_, j) => j !== i) } : c,
        ),
      })),
    cycleRel: (i: number, side: "a" | "b") =>
      setPair((x) => ({
        ...x,
        rels: x.rels.map((r, j) =>
          j === i ? { ...r, [side]: nextKey(r[side]) } : r,
        ),
      })),
    setRel: (i: number, call: string) =>
      setPair((x) => ({
        ...x,
        rels: x.rels.map((r, j) => (j === i ? { ...r, call } : r)),
      })),
    addRel: () =>
      setPair((x) =>
        x.rels.length >= PAIR_LIMITS.rels
          ? x
          : {
              ...x,
              rels: [...x.rels, { a: keys[0]!, b: keys[1]!, call: "", t: "" }],
            },
      ),
    removeRel: (i: number) =>
      setPair((x) => ({ ...x, rels: x.rels.filter((_, j) => j !== i) })),
    setTags: (v: string) =>
      ctx.commit({
        tags: v
          .split(/[\s,]+/)
          .map((t) => t.replace(/^#/, "").trim())
          .filter(Boolean)
          .filter((t, i, a) => a.indexOf(t) === i)
          .slice(0, TAG_MAX.perPost),
      }),
    pickMain: () =>
      ctx.pick({
        title: PAIRTAB.mainTitle,
        slots: [
          { key: "pc", label: PAIRTAB.pcSlot, ratio: PAIR_RATIO.mainPc },
          { key: "mob", label: PAIRTAB.mobSlot, ratio: PAIR_RATIO.mainMob },
        ],
        value: p.main ? { img: p.main.img, crops: p.main.crops } : null,
        onPick: (v) =>
          setPair((x) => ({ ...x, main: { img: v.img, crops: v.crops } })),
      }),
    /** 흉상 1:1 · 전신 3:5 · 두상 3:4 */
    pickChar: (k: CharKey, slot: "bust" | "full" | "head") => {
      const c = p.chars.find((x) => x.key === k)!;
      const cur = c[slot];
      const ratio =
        slot === "bust"
          ? PAIR_RATIO.bust
          : slot === "full"
            ? PAIR_RATIO.full
            : PAIR_RATIO.head;
      const title =
        slot === "bust"
          ? PAIRTAB.bustTitle(k)
          : slot === "full"
            ? PAIRTAB.fullTitle(k)
            : `${k} 두상 넣기`;
      const label =
        slot === "bust"
          ? PAIRTAB.bustSlot
          : slot === "full"
            ? PAIRTAB.fullSlot
            : "두상 3:4";
      ctx.pick({
        title,
        slots: [{ key: "one", label, ratio }],
        value: cur ? { img: cur.img, crops: { one: cur.crop } } : null,
        onPick: (v) =>
          setChar(k, { [slot]: { img: v.img, crop: v.crops.one! } }),
      });
    },
    pickExtra: (i: number | null) => {
      const cur = i === null ? null : p.extras[i]!;
      ctx.pick({
        title: i === null ? PAIRTAB.extraTitle : PAIRTAB.extraCrop,
        slots: [
          { key: "whole", label: PAIRTAB.extraWhole, ratio: null },
          { key: "sq", label: PAIRTAB.extraSq, ratio: 1 },
        ],
        value: cur ? { img: cur.img, crops: cur.crops } : null,
        onPick: (v) =>
          setPair((x) => ({
            ...x,
            extras:
              i === null
                ? [
                    ...x.extras,
                    { img: v.img, crops: v.crops, label: "" },
                  ].slice(0, PAIR_LIMITS.extras)
                : x.extras.map((e, j) =>
                    j === i ? { ...e, img: v.img, crops: v.crops } : e,
                  ),
          })),
      });
    },
    removeExtra: (i: number) =>
      setPair((x) => ({ ...x, extras: x.extras.filter((_, j) => j !== i) })),
  };
}

export type FrameEdit = ReturnType<typeof useFrameEdit>;
export type { PairData };
