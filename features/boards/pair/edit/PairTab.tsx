"use client";

/**
 * 바로 편집의 [페어틀] 탭(시안 5-15 · 5-16) — 여섯 페어틀이 같이 쓰는 칸을 기본형 어둡게 모양으로 채워요(D5 7-5).
 *
 * 위: 메인 페어 그림(PC 가로 16:9 · 폰 세로 9:16 따로 자르기) · "PAIR NO.번호 · SINCE 시작한 날 · #태그"(확정 — 태그는 이 자리에서) ·
 *     페어 이름 · 영문 부제 · 한 줄 소개 · 캐릭터 이름표(흉상 1:1 · 이름 · 키 · 성별).
 * 아래: 캐릭터마다(전신 3:5 · 이름 · 키 · 성별 · 특징 줄 · 머리 / 눈 / 포인트 색 · 대사 · 그릴 때 참고 · 이 캐릭터 빼기) ·
 *     [+ 캐릭터 추가](PAIR_CHARS — 끝에 닿으면 안 보임) · HEIGHT(키 막대) · RELATION(관계 · 관계 줄 · 메모) · SD · EXTRA.
 */

import { useEffect, useRef, useState } from "react";
import { CroppedImage } from "@/components/common/media/CroppedImage";
import type { PickSlot, PickValue } from "@/components/common/media/ImagePicker";
import { useToast } from "@/components/common/toast/ToastProvider";
import { Icon } from "@/components/icons/Icon";
import { PAIR_CHARS, PAIR_LIMITS, SAVE_WAIT, TAG_MAX } from "@/lib/config/limits";
import { CHAR_KEYS, charDefaults, heightNum, heightScale, PAIR_RATIO, type CharKey, type PairChar, type PairData } from "@/lib/data/pair";
import { useNarrow } from "@/lib/shell/useNarrow";
import { PAIRTAB } from "@/lib/text/pair";
import { removeCharWithUndo } from "./charUndo";
import { Field, Slot } from "./parts";
import type { PairEditApi } from "./usePairEdit";
import styles from "./edit.module.css";

export type PickRequest = { title: string; slots: PickSlot[]; value: PickValue | null; onPick: (v: PickValue) => void };

type Props = { ed: PairEditApi; editing: boolean; openPicker: (r: PickRequest) => void };

export function PairTab({ ed, editing, openPicker }: Props) {
  const narrow = useNarrow();
  const toast = useToast();
  const { pair: p, title, tags } = ed.value;
  const setPair = ed.setPair;
  const setChar = (key: CharKey, patch: Partial<PairChar>) => setPair((x) => ({ ...x, chars: x.chars.map((c) => (c.key === key ? { ...c, ...patch } : c)) }));
  const keys = p.chars.map((c) => c.key);
  const next = (k: CharKey) => keys[(keys.indexOf(k) + 1) % keys.length]!;
  const heights = p.chars.map((c) => heightNum(c.h));
  const hs = heightScale(heights);
  const realH = heights.filter((h) => h > 0);
  const hDiff = realH.length ? Math.round(Math.max(...realH) - Math.min(...realH)) : 0;
  const heroCols = p.chars.length <= 3 ? 1 : 2;

  function pickMain() {
    openPicker({
      title: PAIRTAB.mainTitle,
      slots: [
        { key: "pc", label: PAIRTAB.pcSlot, ratio: PAIR_RATIO.mainPc },
        { key: "mob", label: PAIRTAB.mobSlot, ratio: PAIR_RATIO.mainMob },
      ],
      value: p.main ? { img: p.main.img, crops: p.main.crops } : null,
      onPick: (v) => setPair((x) => ({ ...x, main: { img: v.img, crops: v.crops } })),
    });
  }
  function pickPic(key: CharKey, slot: "bust" | "full") {
    const c = p.chars.find((x) => x.key === key)!;
    const cur = c[slot];
    openPicker({
      title: slot === "bust" ? PAIRTAB.bustTitle(key) : PAIRTAB.fullTitle(key),
      slots: [{ key: "one", label: slot === "bust" ? PAIRTAB.bustSlot : PAIRTAB.fullSlot, ratio: slot === "bust" ? PAIR_RATIO.bust : PAIR_RATIO.full }],
      value: cur ? { img: cur.img, crops: { one: cur.crop } } : null,
      onPick: (v) => setChar(key, { [slot]: { img: v.img, crop: v.crops.one! } }),
    });
  }
  const extraSlots: PickSlot[] = [
    { key: "whole", label: PAIRTAB.extraWhole, ratio: null },
    { key: "sq", label: PAIRTAB.extraSq, ratio: 1 },
  ];
  function pickExtra(i: number | null) {
    const cur = i === null ? null : p.extras[i]!;
    openPicker({
      title: i === null ? PAIRTAB.extraTitle : PAIRTAB.extraCrop,
      slots: extraSlots,
      value: cur ? { img: cur.img, crops: cur.crops } : null,
      onPick: (v) =>
        setPair((x) => ({
          ...x,
          extras: i === null ? [...x.extras, { img: v.img, crops: v.crops, label: "" }].slice(0, PAIR_LIMITS.extras) : x.extras.map((e, j) => (j === i ? { ...e, img: v.img, crops: v.crops } : e)),
        })),
    });
  }
  function addChar() {
    const k = CHAR_KEYS.find((x) => !keys.includes(x));
    if (!k || p.chars.length >= PAIR_CHARS.max) return;
    setPair((x) => ({ ...x, chars: [...x.chars, charDefaults(k)] }));
  }
  function removeChar(k: CharKey) {
    if (p.chars.length <= PAIR_CHARS.min) return;
    // 캐릭터를 빼면 그 캐릭터의 칸 · 관계 줄도 같이 지워져요(D5 7-5) · [되돌리기]로 다시(고침 2026-12-03)
    removeCharWithUndo(setPair, toast, k, (x) => ({ ...x, chars: x.chars.filter((c) => c.key !== k), rels: x.rels.filter((r) => r.a !== k && r.b !== k) }));
  }

  const tagText = tags.map((t) => `#${t}`).join(" ");

  return (
    <div data-testid="pair-tab">
      <section className={styles.hero}>
        <Slot filled={!!p.main} empty={narrow ? PAIRTAB.mainEmptyM : PAIRTAB.mainEmpty} label={PAIRTAB.mainAria} chip={PAIRTAB.mainChip} editing={editing} onOpen={pickMain} className={styles.heroImg} testId="pair-main">
          <MainImage p={p} narrow={narrow} />
        </Slot>
        <div className={styles.heroShade} aria-hidden="true" />
        <div className={styles.heroText}>
          <span className={styles.lab}>
            {PAIRTAB.pairNo}
            <Field value={p.no} onCommit={(v) => setPair((x) => ({ ...x, no: v.trim() }))} label={PAIRTAB.noAria} placeholder="01" editing={editing} size={3} maxLength={PAIR_LIMITS.short} />
            {PAIRTAB.since}
            <Field value={p.since} onCommit={(v) => setPair((x) => ({ ...x, since: v.trim() }))} label={PAIRTAB.sinceAria} placeholder={PAIRTAB.sincePh} editing={editing} size={11} maxLength={PAIR_LIMITS.since} />
            {" · "}
            <Field
              value={tagText}
              onCommit={(v) =>
                ed.commit({
                  tags: v
                    .split(/[\s,]+/)
                    .map((t) => t.replace(/^#/, "").trim())
                    .filter(Boolean)
                    .filter((t, i, a) => a.indexOf(t) === i)
                    .slice(0, TAG_MAX.perPost),
                })
              }
              label={PAIRTAB.tagsAria}
              placeholder={PAIRTAB.tagsPh}
              editing={editing}
              size={10}
            />
          </span>
          <h1 className={styles.heroName}>
            <Field value={title} onCommit={(v) => ed.commit({ title: v })} label={PAIRTAB.name} editing={editing} size={9} />
          </h1>
          <span className={styles.heroSub}>
            <Field value={p.sub} onCommit={(v) => setPair((x) => ({ ...x, sub: v }))} label={PAIRTAB.sub} editing={editing} size={8} maxLength={PAIR_LIMITS.field} />
          </span>
          <p className={styles.heroIntro}>
            <Field value={p.intro} onCommit={(v) => setPair((x) => ({ ...x, intro: v }))} label={PAIRTAB.intro} editing={editing} size={17} maxLength={PAIR_LIMITS.field} />
          </p>
        </div>
        <div className={styles.heroChars} style={{ gridTemplateColumns: `repeat(${heroCols}, ${narrow ? "minmax(0, 1fr)" : "auto"})` }}>
          {p.chars.map((c) => (
            <div key={c.key} className={styles.heroChar}>
              <Slot filled={!!c.bust} empty={PAIRTAB.bustEmpty} label={PAIRTAB.bustAria(c.key)} editing={editing} onOpen={() => pickPic(c.key, "bust")} className={styles.bust}>
                <CroppedImage img={c.bust?.img} ratio={1} crop={c.bust?.crop} className={styles.cardSlot} />
              </Slot>
              <span className={styles.heroCharText}>
                <strong className={styles.charName}>
                  <Field value={c.name} onCommit={(v) => setChar(c.key, { name: v })} label={PAIRTAB.charPh(c.key)} editing={editing} size={13} maxLength={PAIR_LIMITS.field} />
                </strong>
                <span className={styles.heroCharMeta}>
                  <Field value={c.h} onCommit={(v) => setChar(c.key, { h: v })} label={PAIRTAB.height} editing={editing} size={7} maxLength={PAIR_LIMITS.short} />
                  {PAIRTAB.heightUnit} · <Field value={c.sex} onCommit={(v) => setChar(c.key, { sex: v })} label={PAIRTAB.sex} editing={editing} size={5} maxLength={PAIR_LIMITS.field} />
                </span>
              </span>
            </div>
          ))}
        </div>
      </section>

      <div className={styles.body}>
        <div className={styles.chars}>
          {p.chars.map((c) => (
            <section key={c.key} className={styles.charSec} style={{ ["--point" as string]: c.point }} data-testid="pair-char">
              {editing && p.chars.length > PAIR_CHARS.min && (
                <button type="button" className={styles.xrm} onClick={() => removeChar(c.key)} aria-label={PAIRTAB.removeChar} title={PAIRTAB.removeChar}>
                  <Icon name="close" size={12} />
                </button>
              )}
              <Slot filled={!!c.full} empty={PAIRTAB.fullEmpty(c.key)} label={PAIRTAB.fullAria(c.key)} chip={PAIRTAB.crop} editing={editing} onOpen={() => pickPic(c.key, "full")} className={styles.full}>
                <CroppedImage img={c.full?.img} ratio={PAIR_RATIO.full} crop={c.full?.crop} className={styles.cardSlot} />
              </Slot>
              <div className={styles.charInfo}>
                <span className={styles.lab}>{PAIRTAB.character(c.key)}</span>
                <strong className={styles.charBig}>
                  <Field value={c.name} onCommit={(v) => setChar(c.key, { name: v })} label={PAIRTAB.charPh(c.key)} editing={editing} size={13} maxLength={PAIR_LIMITS.field} />
                </strong>
                <table className={styles.tb}>
                  <tbody>
                    <tr>
                      <th>{PAIRTAB.height}</th>
                      <td>
                        <Field value={c.h} onCommit={(v) => setChar(c.key, { h: v })} label={PAIRTAB.height} editing={editing} size={5} maxLength={PAIR_LIMITS.short} />
                        {PAIRTAB.heightUnit}
                      </td>
                    </tr>
                    <tr>
                      <th>{PAIRTAB.sexLabel}</th>
                      <td>
                        <Field value={c.sex} onCommit={(v) => setChar(c.key, { sex: v })} label={PAIRTAB.sex} editing={editing} size={5} maxLength={PAIR_LIMITS.field} />
                      </td>
                    </tr>
                    <tr>
                      <th>{PAIRTAB.featsLabel}</th>
                      <td>
                        <Field
                          value={c.feats.join("\n")}
                          onCommit={(v) =>
                            setChar(c.key, {
                              feats: v
                                .split("\n")
                                .map((x) => x.trim())
                                .filter(Boolean)
                                .slice(0, PAIR_LIMITS.feats),
                            })
                          }
                          label={PAIRTAB.feats}
                          editing={editing}
                          multiline
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
                <div className={styles.colors}>
                  <ColorPick color={c.hair} label={PAIRTAB.hairAria} text={PAIRTAB.hair} editing={editing} onPick={(v) => setChar(c.key, { hair: v })} />
                  <ColorPick color={c.eye} label={PAIRTAB.eyeAria} text={PAIRTAB.eye} editing={editing} onPick={(v) => setChar(c.key, { eye: v })} />
                  <ColorPick color={c.point} label={PAIRTAB.pointAria} text={PAIRTAB.point} editing={editing} onPick={(v) => setChar(c.key, { point: v })} />
                </div>
                <div className={styles.bub}>
                  <Field value={c.line} onCommit={(v) => setChar(c.key, { line: v })} label={PAIRTAB.line} editing={editing} size={13} maxLength={PAIR_LIMITS.field} />
                </div>
                <div className={styles.noteBox}>
                  <span className={styles.lab}>{PAIRTAB.note}</span>
                  <br />
                  <Field value={c.note} onCommit={(v) => setChar(c.key, { note: v })} label={PAIRTAB.notePh} editing={editing} size={17} maxLength={PAIR_LIMITS.field} />
                </div>
              </div>
            </section>
          ))}
          {editing && p.chars.length < PAIR_CHARS.max && (
            <button type="button" className={styles.addChar} onClick={addChar} data-testid="pair-add-char">
              {PAIRTAB.addChar}
            </button>
          )}
        </div>

        <section>
          <div className={styles.lab} style={{ marginBottom: 10 }}>
            {PAIRTAB.heightHead(hDiff)}
          </div>
          <div className={styles.heights} data-testid="pair-heights" data-floor={hs.floor}>
            <div className={styles.hplot}>
              {hs.ticks.map((t) => (
                <span key={t} className={styles.htick} style={{ bottom: `${Math.round((t - hs.floor) * hs.pxPerCm)}px` }} aria-hidden="true">
                  <span>{t}</span>
                </span>
              ))}
              {p.chars.map((c, i) => (
                <div key={c.key} className={styles.hcol}>
                  <span>
                    {c.h}
                    {PAIRTAB.heightUnit}
                  </span>
                  <span className={styles.hbar} style={{ height: `${hs.bars[i]}px`, background: c.point }} data-h={heights[i]} />
                </div>
              ))}
            </div>
            <div className={styles.hnames}>
              {p.chars.map((c) => (
                <span key={c.key}>{c.key}</span>
              ))}
            </div>
          </div>
          <p className={styles.small}>{hs.ticks.length ? PAIRTAB.heightScaleNote(hs.floor) : PAIRTAB.heightNote}</p>
        </section>

        <section>
          <div className={styles.lab} style={{ marginBottom: 10 }}>
            {PAIRTAB.relation}
          </div>
          <table className={styles.tb} style={{ maxWidth: 640 }}>
            <tbody>
              <tr>
                <th>{PAIRTAB.relTitle}</th>
                <td>
                  <Field value={p.rel_title} onCommit={(v) => setPair((x) => ({ ...x, rel_title: v }))} label={PAIRTAB.relTitlePh} editing={editing} size={5} maxLength={PAIR_LIMITS.field} />
                </td>
              </tr>
            </tbody>
          </table>
          <div className={styles.rels}>
            {p.rels.map((r, i) => (
              <div key={i} className={styles.rrow} data-testid="pair-rel">
                <span className={styles.rl}>
                  {editing ? (
                    <>
                      <button type="button" className={styles.etx} aria-label={PAIRTAB.relFrom} onClick={() => setPair((x) => ({ ...x, rels: x.rels.map((y, j) => (j === i ? { ...y, a: next(y.a) } : y)) }))}>
                        {r.a} ▾
                      </button>
                      →
                      <button type="button" className={styles.etx} aria-label={PAIRTAB.relTo} onClick={() => setPair((x) => ({ ...x, rels: x.rels.map((y, j) => (j === i ? { ...y, b: next(y.b) } : y)) }))}>
                        {r.b} ▾
                      </button>
                    </>
                  ) : (
                    `${r.a} → ${r.b}`
                  )}
                </span>
                <span className={styles.rv}>
                  <Field value={r.call} onCommit={(v) => setPair((x) => ({ ...x, rels: x.rels.map((y, j) => (j === i ? { ...y, call: v } : y)) }))} label={PAIRTAB.callAria} placeholder={PAIRTAB.call} editing={editing} maxLength={PAIR_LIMITS.field} />
                  {editing && (
                    <button type="button" className={styles.erm} aria-label={PAIRTAB.relRemove} onClick={() => setPair((x) => ({ ...x, rels: x.rels.filter((_, j) => j !== i) }))}>
                      <Icon name="close" size={12} />
                    </button>
                  )}
                </span>
              </div>
            ))}
            {editing && p.rels.length < PAIR_LIMITS.rels && (
              <button type="button" className={styles.eadd} onClick={() => setPair((x) => ({ ...x, rels: [...x.rels, { a: keys[0]!, b: keys[1]!, call: "", t: "" }] }))}>
                {PAIRTAB.addRel}
              </button>
            )}
          </div>
          <table className={styles.tb} style={{ maxWidth: 640 }}>
            <tbody>
              <tr>
                <th>{PAIRTAB.memo}</th>
                <td>
                  <Field value={p.memo} onCommit={(v) => setPair((x) => ({ ...x, memo: v }))} label={PAIRTAB.memoPh} editing={editing} size={8} maxLength={PAIR_LIMITS.memo} />
                </td>
              </tr>
            </tbody>
          </table>
        </section>

        <section>
          <div className={styles.lab} style={{ marginBottom: 10 }}>
            {PAIRTAB.extras}
          </div>
          <div className={styles.extras}>
            {p.extras.map((x, i) => (
              <div key={i} className={styles.extra} data-testid="pair-extra">
                {editing && (
                  <button type="button" className={styles.extraRm} onClick={() => setPair((y) => ({ ...y, extras: y.extras.filter((_, j) => j !== i) }))} aria-label={PAIRTAB.extraRemove}>
                    <Icon name="minus" size={12} />
                  </button>
                )}
                <Slot filled empty="" label={PAIRTAB.extraCrop} chip={PAIRTAB.crop} editing={editing} onOpen={() => pickExtra(i)} className={styles.extraSlot}>
                  <CroppedImage img={x.img} ratio={1} crop={x.crops.sq} className={styles.cardSlot} />
                </Slot>
                <span className={styles.extraLabel}>
                  <Field value={x.label} onCommit={(v) => setPair((y) => ({ ...y, extras: y.extras.map((e, j) => (j === i ? { ...e, label: v } : e)) }))} label={PAIRTAB.extraLabelAria} placeholder={PAIRTAB.extraLabel} editing={editing} size={5} maxLength={PAIR_LIMITS.field} />
                </span>
              </div>
            ))}
            {editing && p.extras.length < PAIR_LIMITS.extras && (
              <button type="button" className={[styles.slot, styles.extraSlot].join(" ")} data-empty="1" onClick={() => pickExtra(null)}>
                <span className={styles.slotText}>{PAIRTAB.addExtra}</span>
              </button>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

/** 메인 그림 — PC는 16:9 맞춤, 폰은 9:16 맞춤을 칸 가득히 */
function MainImage({ p, narrow }: { p: PairData; narrow: boolean }) {
  if (!p.main) return null;
  return <CroppedImage img={p.main.img} ratio={narrow ? PAIR_RATIO.mainMob : PAIR_RATIO.mainPc} crop={narrow ? p.main.crops.mob : p.main.crops.pc} className={styles.cardSlot} />;
}

/** 색 고르기 — 고르는 동안은 화면에서만 바꾸고, 손을 멈추면(0.4초) 한 번 저장해요 */
function ColorPick({ color, label, text, editing, onPick }: { color: string; label: string; text: string; editing: boolean; onPick: (v: string) => void }) {
  const [local, setLocal] = useState(color);
  const [was, setWas] = useState(color);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (color !== was) {
    setWas(color);
    setLocal(color);
  }
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <label className={styles.cpick}>
      <span className={styles.cbox} style={{ background: local }}>
        <input
          type="color"
          value={local}
          disabled={!editing}
          onChange={(e) => {
            const v = e.target.value.toLowerCase();
            setLocal(v);
            if (timer.current) clearTimeout(timer.current);
            timer.current = setTimeout(() => onPick(v), SAVE_WAIT.ms);
          }}
          aria-label={label}
        />
      </span>
      {text}
    </label>
  );
}

