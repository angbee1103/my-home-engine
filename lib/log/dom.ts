/**
 * 로그 파일 읽기(F14 · 브라우저 안에서만 — D8 7-5).
 *
 * - 파일 내용을 글자로 받아 DOMParser로 "보지 않는 문서"를 만들어요. 이 문서는 화면에 붙이지 않아서 스크립트가 돌지 않고
 *   그림 · 글꼴 같은 바깥 것도 불러오지 않아요. 우리는 글자(textContent)와 정해진 속성 몇 개만 꺼내요.
 * - 코코포리아 "로그 출력"(새 모양 article · 옛 모양 p/span) · Roll20 "Show on One Page" 저장 HTML · 그냥 글(붙여넣기)을 알아봐요.
 * - 코코포리아 얼굴 그림은 파일 안의 CSS에 든 data: 그림(png · jpeg · gif · webp)만 꺼내요 — 올릴 때 다른 사진처럼 다시 검사해요.
 */

import { HOME_TZ } from "@/lib/config/limits";
import { gradeOf } from "@/lib/data/log";
import { isDecorLine, normalizeColor, parsePaste, parseRollText, parseStatText, splitInlineRoll, type ParsedFile, type RawMsg } from "./raw";

const FACE_DATA = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=\s]+$/;
const FACE_MAX_CHARS = 2_800_000; // 얼굴 그림 하나 약 2MB까지

/** 줄바꿈(<br>)을 살려 글만 꺼내요 */
function textOf(el: Element | null): string {
  if (!el) return "";
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll("br").forEach((b) => b.replaceWith("\n"));
  return (c.textContent ?? "").replace(/ /g, " ").replace(/[ \t]+\n/g, "\n").trim();
}

/** 코코포리아 CSS 안의 얼굴 그림(.avatar-image-N { background-image: url("data:…") }) */
function ccfoliaFaces(doc: Document): Record<string, string> {
  const out: Record<string, string> = {};
  const css = [...doc.querySelectorAll("style")].map((s) => s.textContent ?? "").join("\n");
  const re = /\.avatar-image-(\d+)\s*\{[^}]*?background-image:\s*url\(\s*["']?(data:image\/[a-z]+;base64,[A-Za-z0-9+/=\s]+)["']?\s*\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const url = m[2]!.replace(/\s+/g, "");
    if (url.length <= FACE_MAX_CHARS && FACE_DATA.test(url)) out[`cc${m[1]}`] = url;
  }
  return out;
}

const CH_LABEL: Record<string, string> = { main: "[메인]", other: "[잡담]", info: "[정보]" };

/** 코코포리아 새 모양 — <article class="message" data-channel="…"> */
function ccfoliaNew(doc: Document): RawMsg[] {
  const out: RawMsg[] = [];
  doc.querySelectorAll("article.message, article[data-channel]").forEach((a) => {
    const ch = a.getAttribute("data-channel") ?? "main";
    const label = textOf(a.querySelector(".channel-name")) || CH_LABEL[ch] || `[${ch}]`;
    const time = a.querySelector("time")?.getAttribute("datetime") ?? null;
    const at = time && !Number.isNaN(new Date(time).getTime()) ? new Date(time).toISOString() : null;
    const sp = a.querySelector(".speaker");
    const who = textOf(sp);
    const colorMatch = (sp?.getAttribute("style") ?? "").match(/--speaker-color\s*:\s*([^;]+)/);
    const color = normalizeColor(colorMatch?.[1]);
    const av = [...a.querySelectorAll("[class*='avatar-image-']")].map((x) => x.getAttribute("class") ?? "").join(" ").match(/avatar-image-(\d+)/);
    const face = av ? `cc${av[1]}` : null;
    const text = textOf(a.querySelector(".message-text"));
    const rr = a.querySelector("[class*='roll-result']");
    const base = { key: out.length, at, group: label, who, color, face };
    if (a.classList.contains("system")) {
      const st = parseStatText(text);
      if (st) out.push({ ...base, who: st.who, kind: "stat", text, stat: st.stat, system: true });
      else out.push({ ...base, who: "", kind: "narr", text, system: true });
      return;
    }
    if (rr) {
      const r = parseRollText(text, textOf(rr));
      if ("err" in r) out.push({ ...base, kind: "dice", text, err: true });
      else out.push({ ...base, kind: "dice", text, dice: r.dice, raw: `${text} ${textOf(rr)}` });
      return;
    }
    out.push({ ...base, kind: "say", text });
  });
  return out;
}

/** 코코포리아 옛 모양 — <p style="color:…"><span>[main]</span><span>이름</span> : <span>글</span></p> */
function ccfoliaOld(doc: Document): RawMsg[] {
  const out: RawMsg[] = [];
  doc.querySelectorAll("p").forEach((p) => {
    const spans = [...p.children].filter((c) => c.tagName === "SPAN");
    if (spans.length < 3) return;
    const tab = textOf(spans[0]!).match(/^\[(.+)\]$/);
    if (!tab) return;
    const label = CH_LABEL[tab[1]!] ?? `[${tab[1]}]`;
    const who = textOf(spans[1]!);
    const body = textOf(spans[2]!);
    const color = normalizeColor((p.getAttribute("style") ?? "").match(/color\s*:\s*([^;]+)/)?.[1]);
    const base = { key: out.length, at: null, group: label, who, color, face: null };
    const st = who === "system" || who === "システム" ? parseStatText(body) : null;
    if (st) return void out.push({ ...base, who: st.who, kind: "stat", text: body, stat: st.stat, system: true });
    const inline = splitInlineRoll(body);
    const r = inline ? parseRollText(inline.cmd, inline.result) : null;
    if (r && "err" in r) return void out.push({ ...base, kind: "dice", text: body, err: true });
    if (r) return void out.push({ ...base, kind: "dice", text: inline!.cmd, dice: r.dice, raw: body });
    out.push({ ...base, kind: "say", text: body });
  });
  return out;
}

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

/** Roll20 시각 "September 25, 2026 7:02PM" · "7:02PM"(앞 날짜 이어받기) — 홈 시간대의 시각으로 봐요 */
function roll20Time(t: string, prevDay: { y: number; m: number; d: number } | null): { at: string; day: { y: number; m: number; d: number } } | null {
  const s = t.trim();
  const full = s.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})\s+(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  const only = s.match(/^(\d{1,2}):(\d{2})\s*([AP]M)$/i);
  let day = prevDay;
  let hh: number, mm: number, ap: string;
  if (full) {
    const mi = MONTHS.indexOf(full[1]!.toLowerCase());
    if (mi < 0) return null;
    day = { y: Number(full[3]), m: mi, d: Number(full[2]) };
    hh = Number(full[4]);
    mm = Number(full[5]);
    ap = full[6]!.toUpperCase();
  } else if (only && day) {
    hh = Number(only[1]);
    mm = Number(only[2]);
    ap = only[3]!.toUpperCase();
  } else return null;
  const h24 = (hh % 12) + (ap === "PM" ? 12 : 0);
  // 홈 시간대(지금은 한국 — 서머타임 없음)의 시각 → 세계 표준시
  const offsetMin = HOME_TZ.default === "Asia/Seoul" ? 9 * 60 : 0;
  const ms = Date.UTC(day.y, day.m, day.d, h24, mm) - offsetMin * 60000;
  return { at: new Date(ms).toISOString(), day };
}

/** Roll20 — #textchat 안의 <div class="message general | desc | emote | rollresult"> */
function roll20(doc: Document): RawMsg[] {
  const root = doc.querySelector("#textchat") ?? doc.body;
  const out: RawMsg[] = [];
  let who = "";
  let at: string | null = null;
  let day: { y: number; m: number; d: number } | null = null;
  root.querySelectorAll("div.message").forEach((el) => {
    const cls = [...el.classList];
    const by = el.querySelector(":scope > .by, .by");
    const follow = !by;
    if (by) who = textOf(by).replace(/:$/, "").trim();
    const ts = el.querySelector(".tstamp");
    if (ts) {
      const r = roll20Time(textOf(ts), day);
      if (r) {
        at = r.at;
        day = r.day;
      }
    }
    const body = el.cloneNode(true) as Element;
    body.querySelectorAll(".by, .tstamp, .avatar, .spacer, .flyout").forEach((x) => x.remove());
    const base = { key: out.length, at, color: null, face: null, follow };
    if (cls.includes("desc")) {
      const text = textOf(body);
      if (!text) return;
      if (isDecorLine(text)) out.push({ ...base, group: "장식 줄", who: "", kind: "sep", text: "" });
      else out.push({ ...base, group: "나레이션", who: "", kind: "narr", text });
      return;
    }
    if (cls.includes("emote")) {
      const text = textOf(body);
      if (text) out.push({ ...base, group: "엔딩 문구", who: "", kind: "end", text });
      return;
    }
    const tmpl = el.querySelector("[class*='sheet-rolltemplate']");
    if (tmpl) {
      const cap = textOf(tmpl.querySelector("caption"));
      const vals = [...tmpl.querySelectorAll(".inlinerollresult")].map((x) => Number(textOf(x))).filter((n) => Number.isFinite(n));
      let result = "";
      let dmg: number | null = null;
      tmpl.querySelectorAll("tr").forEach((tr) => {
        const cells = [...tr.querySelectorAll("td, th")].map((c) => textOf(c));
        if (cells[0]?.includes("판정결과")) result = cells[1] ?? "";
        if (cells[0]?.includes("피해")) {
          const n = tr.querySelector(".inlinerollresult");
          dmg = n ? Number(textOf(n)) : null;
        }
      });
      const g = gradeOf(result);
      out.push({ ...base, group: "굴림", who, kind: "dice", text: cap, dice: { expr: vals[0] !== undefined ? `1D100<=${vals[0]}` : "", skill: cap.slice(0, 60), target: vals[0] ?? null, value: vals[3] ?? vals.at(-1) ?? null, result: g.result, grade: g.grade, dice: [], dmg } });
      return;
    }
    if (cls.includes("rollresult")) {
      const formula = textOf(el.querySelector(".formula")).replace(/^rolling\s*/i, "");
      const dice = [...el.querySelectorAll(".didroll")].map((x) => Number(textOf(x))).filter((n) => Number.isFinite(n)).slice(0, 40);
      const total = Number(textOf(el.querySelector(".rolled")));
      out.push({ ...base, group: "굴림", who, kind: "dice", text: formula, dice: { expr: formula.slice(0, 120), skill: "", target: null, value: Number.isFinite(total) ? total : null, result: "", grade: "none", dice, dmg: null } });
      return;
    }
    const text = textOf(body);
    if (!text) return;
    out.push({ ...base, group: "대사", who, kind: "say", text });
  });
  return out;
}

const firstLast = (msgs: RawMsg[]) => {
  const t = msgs.map((m) => m.at).filter((x): x is string => !!x).sort();
  return { first: t[0] ?? null, last: t.at(-1) ?? null };
};

/** 파일 하나 읽기 — 어떤 로그인지 스스로 알아봐요 */
export function parseLogText(name: string, bytes: number, text: string, hint: "auto" | "paste" = "auto"): ParsedFile {
  const looksHtml = hint !== "paste" && /<(html|body|div|article|p)[\s>]/i.test(text.slice(0, 200000));
  if (looksHtml) {
    const doc = new DOMParser().parseFromString(text, "text/html");
    if (doc.querySelector("#textchat") || doc.querySelector("div.message .by")) {
      const msgs = roll20(doc);
      return { name, bytes, from: "roll20", msgs, faces: {}, ...firstLast(msgs) };
    }
    const fresh = ccfoliaNew(doc);
    if (fresh.length) return { name, bytes, from: "ccfolia", msgs: fresh, faces: ccfoliaFaces(doc), ...firstLast(fresh) };
    const old = ccfoliaOld(doc);
    if (old.length) return { name, bytes, from: "ccfolia", msgs: old, faces: {}, ...firstLast(old) };
    // 모르는 HTML — 글자만 꺼내 붙여넣기처럼 읽어요
    const msgs = parsePaste(doc.body?.textContent ?? "");
    return { name, bytes, from: "paste", msgs, faces: {}, first: null, last: null };
  }
  const msgs = parsePaste(text);
  return { name, bytes, from: "paste", msgs, faces: {}, first: null, last: null };
}
