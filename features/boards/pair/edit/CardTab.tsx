"use client";

/**
 * 바로 편집의 [목록 카드] 탭(시안 5-15 · 5-16) — 페어 목록에서 이 페어가 보일 카드를 카드 모양 그대로 눌러서 채워요.
 *
 * - 목록 모양은 게시판 전체가 같이 써요(제어판). 위 줄의 "목록 테마 미리보기"로 다른 모양의 카드도 미리 채울 수 있어요.
 * - 카드 색 · 이름 폰트(+ 폰트 추가… → 글꼴 창) · 띠지 이름 칸(글자 / 사진).
 * - 카드 글자(가게 이름 · TOTAL · THANK YOU · 커뮤 이름 · 티켓 칸 · VOL · 작은 글 · 번호 …)는 비워 두면 목록처럼 저절로 채운 값이에요
 *   (확정 2026-12-02). 칸에 저절로 값이 들어 있고, 고치면 그 글이 저장돼요(저절로 값과 같게 두면 계속 저절로).
 * - 캐릭터 A · B 이름(CD)은 페어틀의 이름과 같은 칸이에요(고치면 페어틀에서도 바뀌어요).
 */

import { PAIR_LIMITS } from "@/lib/config/limits";
import { autoCard, cardModel, COVER_SLOT, fontsIn, inkOn, type CardCtx, type CardTextKey, type KV, type PairData, type PairImg, type PairListTheme } from "@/lib/data/pair";
import { fontCss, fontLabel, FONT_PRESETS, sameFont, type FontPick } from "@/lib/media/fonts";
import { CARDTAB } from "@/lib/text/pair";
import { PAIR_CARDS } from "@/features/list-themes/pair/registry";
import type { CardImageSlot, CardTextSlot, PairCardKit, TextOpt } from "@/features/list-themes/pair/types";
import { cardImage } from "../PairCards";
import type { PickRequest } from "./PairTab";
import { Field, Slot } from "./parts";
import type { PairEditApi } from "./usePairEdit";
import styles from "./edit.module.css";

type Props = {
  ed: PairEditApi;
  editing: boolean;
  theme: PairListTheme;
  ctx: Omit<CardCtx, "title" | "tags">;
  narrow: boolean;
  openPicker: (r: PickRequest) => void;
  /** 이름 폰트 [+ 폰트 추가…] → 글꼴 창(이름 폰트 하나) */
  openNameFont: () => void;
};

const TEXT_KEYS = new Set<string>(["comm", "shop", "total_k", "total_v", "thanks", "tk_no", "tk_who", "tk_sub", "obi_no"]);

export function CardTab({ ed, editing, theme, ctx, narrow, openPicker, openNameFont }: Props) {
  const { pair: p, title, tags } = ed.value;
  const full: CardCtx = { ...ctx, title, tags };
  const m = cardModel(p, full);
  const auto = autoCard(p, full);
  const setCard = (fn: (c: PairData["card"]) => PairData["card"]) => ed.setPair((x) => ({ ...x, card: fn(x.card) }));
  const { Card } = PAIR_CARDS[theme];
  const used = fontsIn(p);

  /** 저절로 값과 같으면 비워 둬요(계속 저절로) */
  const keepAuto = (v: string, a: string) => (v.trim() === a.trim() ? "" : v.trim());

  function setText(slot: CardTextSlot, v: string) {
    if (slot === "title") return ed.commit({ title: v });
    if (slot === "a" || slot === "b") {
      const i = slot === "a" ? 0 : 1;
      return ed.setPair((x) => ({ ...x, chars: x.chars.map((c, j) => (j === i ? { ...c, name: v.trim() } : c)) }));
    }
    if (TEXT_KEYS.has(slot)) {
      const k = slot as CardTextKey;
      return setCard((c) => ({ ...c, texts: { ...c.texts, [k]: keepAuto(v, auto.texts[k]) } }));
    }
    if (slot === "date" || slot === "vol" || slot === "small") return setCard((c) => ({ ...c, [slot]: keepAuto(v, auto[slot]) }));
    const [kind, idx, part] = slot.split(".") as ["line" | "tk", string, "k" | "v"];
    const i = Number(idx);
    if (kind === "line") {
      setCard((c) => {
        const base: KV[] = c.lines.length ? c.lines.map((l) => ({ ...l })) : m.lines.map((l) => ({ ...l }));
        if (base[i]) base[i] = { ...base[i]!, [part]: v.trim() };
        return { ...c, lines: base.slice(0, PAIR_LIMITS.lines) };
      });
    } else {
      setCard((c) => {
        const base: KV[] = [0, 1, 2].map((j) => ({ k: c.tk[j]?.k ?? "", v: c.tk[j]?.v ?? "" }));
        base[i] = { ...base[i]!, [part]: keepAuto(v, auto.tk[i]![part]) };
        return { ...c, tk: base };
      });
    }
  }

  /** 칸에 보일 값 — 이름 A / B는 이름 그대로(목록의 "외 N명" 없이) */
  function rawValue(slot: CardTextSlot, shown: string): string {
    if (slot === "a") return p.chars[0]?.name ?? "";
    if (slot === "b") return p.chars[1]?.name ?? "";
    return shown;
  }

  function pickImage(slot: CardImageSlot) {
    const cur: PairImg | null = slot === "cd" ? p.card.cd_img : slot === "name" ? p.card.name_img : p.card.cover_img;
    const slots =
      slot === "cd"
        ? [{ key: "r11", label: CARDTAB.cdSlot, ratio: 1 }]
        : slot === "name"
          ? [
              { key: "r13", label: CARDTAB.nameSlots[0], ratio: 1 / 3 },
              { key: "r12", label: CARDTAB.nameSlots[1], ratio: 1 / 2 },
            ]
          : [{ key: COVER_SLOT[theme].key, label: COVER_SLOT[theme].label, ratio: COVER_SLOT[theme].ratio }];
    openPicker({
      title: slot === "cd" ? CARDTAB.cdTitle : slot === "name" ? CARDTAB.nameImgTitle : CARDTAB.coverAria(COVER_SLOT[theme].label.split(" ")[0]!),
      slots,
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) => {
        // 같은 그림이면 다른 목록 모양의 맞춤은 그대로 두고 이 비율만 바꿔요
        const keep = cur && JSON.stringify(cur.img) === JSON.stringify(v.img) ? cur.crops : {};
        const next: PairImg = { img: v.img, crops: { ...keep, ...v.crops } };
        setCard((c) => (slot === "cd" ? { ...c, cd_img: next } : slot === "name" ? { ...c, name_img: next } : { ...c, cover_img: next }));
      },
    });
  }

  const kit: PairCardKit = {
    editing,
    text: (slot, shown, o: TextOpt) => (
      <Field value={rawValue(slot, shown)} onCommit={(v) => setText(slot, v)} label={o.label} placeholder={o.placeholder} editing={editing} size={o.size} multiline={o.multiline} maxLength={o.multiline ? PAIR_LIMITS.memo : PAIR_LIMITS.field} />
    ),
    image: (slot) => {
      const cur = slot === "cd" ? p.card.cd_img : slot === "name" ? p.card.name_img : p.card.cover_img;
      const label = slot === "cd" ? CARDTAB.cdEmpty : slot === "name" ? CARDTAB.nameImgEmpty : theme === "obi" ? "+ 투명 배경 그림" : `+ ${COVER_SLOT[theme].label}`;
      return (
        <Slot filled={!!cur} empty={label} label={slot === "cd" ? CARDTAB.cdAria : label.replace(/^\+ /, "") + " 넣기"} editing={editing} onOpen={() => pickImage(slot)} className={styles.cardSlot} testId={`pair-card-${slot}`}>
          {cardImage(p, theme, slot)}
        </Slot>
      );
    },
    addLine: editing
      ? () =>
          setCard((c) => {
            const base = c.lines.length ? c.lines : m.lines;
            return { ...c, lines: [...base, { k: "", v: "" }].slice(0, PAIR_LIMITS.lines) };
          })
      : undefined,
  };
  // 줄을 더하면 빈 줄도 칸으로 보여요(목록에서는 빈 줄은 안 보여요)
  const shownModel = editing && p.card.lines.length ? { ...m, lines: p.card.lines } : m;

  const fontOpts: { pick: FontPick | null; label: string }[] = [{ pick: null, label: "테마 기본" }, ...FONT_PRESETS.map((f) => ({ pick: f.pick, label: f.sub })), ...used.filter((u) => !FONT_PRESETS.some((f) => sameFont(f.pick, u))).map((u) => ({ pick: u, label: fontLabel(u) }))];
  const fontIdx = fontOpts.findIndex((o) => sameFont(o.pick, p.card.name_font));

  return (
    <div className={styles.cardTab} data-testid="card-tab">
      <p className={styles.cardIntro}>
        {CARDTAB.intro1}
        <br />
        {CARDTAB.intro2}
      </p>
      <div className={styles.cardCtl}>
        <label className={styles.sel}>
          {CARDTAB.color}
          <span className={styles.cbox} style={{ background: p.card.color, width: 22, height: 22 }}>
            <input type="color" value={p.card.color} disabled={!editing} onChange={(e) => setCard((c) => ({ ...c, color: e.target.value.toLowerCase() }))} aria-label={CARDTAB.color} />
          </span>
          <code>{p.card.color}</code>
        </label>
        <label className={styles.sel}>
          {CARDTAB.nameFont}
          <select
            value={fontIdx < 0 ? 0 : fontIdx}
            disabled={!editing}
            onChange={(e) => {
              if (e.target.value === "add") return openNameFont();
              const o = fontOpts[Number(e.target.value)];
              if (o) setCard((c) => ({ ...c, name_font: o.pick }));
            }}
          >
            {fontOpts.map((o, i) => (
              <option key={i} value={i}>
                {o.label}
              </option>
            ))}
            <option value="add">{CARDTAB.addFont}</option>
          </select>
        </label>
        {theme === "obi" && (
          <span className={styles.nameSeg} role="group" aria-label={CARDTAB.nameCell}>
            {CARDTAB.nameCell}
            <button type="button" aria-pressed={p.card.name_mode === "text"} disabled={!editing} onClick={() => setCard((c) => ({ ...c, name_mode: "text" }))}>
              {CARDTAB.text}
            </button>
            <button type="button" aria-pressed={p.card.name_mode === "photo"} disabled={!editing} onClick={() => setCard((c) => ({ ...c, name_mode: "photo" }))}>
              {CARDTAB.photo}
            </button>
          </span>
        )}
      </div>
      {theme === "obi" && p.card.name_mode === "photo" && <p className={styles.cardIntro}>{CARDTAB.obiPhotoHint}</p>}
      <div className={styles.cardPreview} data-theme={theme} style={{ color: theme === "receipt" || theme === "ticket" || theme === "obi" ? inkOn(p.card.color) : undefined }}>
        <Card m={shownModel} nameFont={fontCss(p.card.name_font, "var(--font-title)")} kit={kit} narrow={narrow} namePhoto={theme === "obi" && p.card.name_mode === "photo"} />
        {theme === "minimal" && <p className={styles.small} style={{ color: "color-mix(in srgb, var(--c-tx) 62%, var(--c-sf))" }}>{CARDTAB.minimalNote}</p>}
      </div>
    </div>
  );
}
