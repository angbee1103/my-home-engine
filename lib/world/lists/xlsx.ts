/**
 * 붙여넣기 양식(.xlsx) 만들기(W9-②-다 · D11-W9-2 3-4) — 브라우저에서 바로 만들어요(서버 · 새 라이브러리 0).
 *
 * - 표마다 시트 하나: 첫 줄은 칸 이름, 고르는 칸은 펼침 목록(목록에 없는 글도 적을 수 있어요 — 틀리면 붙여넣은 뒤에 알려요).
 * - 모든 칸은 "글자"로 — 1D6이나 1-2가 날짜로 바뀌지 않게.
 * - 끝에 〈칸 설명〉(적는 법 · 예시)과 〈고르는 값〉 시트. 예시 줄은 표에 안 넣어요(그대로 복사해 들어가지 않게).
 * - 세계의 이름들(분류 · 아이템 …)이 들어 있어서 GM 화면에서만 만들어요.
 */
import { makeZip } from "@/lib/media/zip";
import type { ListKind } from "../keys";
import { PASTE } from "../limits";
import { PA } from "../textPaste";
import { tablesOf, type PasteCol } from "./paste";
import type { ListCtx } from "./spec";

const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** 0 → A · 26 → AA */
export function colName(i: number): string {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
/** 시트 이름 — 못 쓰는 글자를 빼고 31자까지 · 겹치면 번호 */
export function sheetNames(list: readonly string[]): string[] {
  const seen = new Set<string>();
  return list.map((raw) => {
    const base = raw.replace(/[\][:*?/\\']/g, " ").replace(/\s+/g, " ").trim().slice(0, 31) || "표";
    let s = base;
    for (let n = 2; seen.has(s.toLowerCase()); n++) s = `${base.slice(0, 31 - String(n).length - 1)} ${n}`;
    seen.add(s.toLowerCase());
    return s;
  });
}
type Cell = { v: string; s?: number };
type Sheet = { name: string; rows: Cell[][]; widths: number[]; freeze?: boolean; drops?: { at: number; ref: string }[] };
const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

function sheetXml(s: Sheet): string {
  const cell = (c: Cell, r: number, i: number) => (c.v === "" && !c.s ? "" : `<c r="${colName(i)}${r + 1}" t="inlineStr" s="${c.s ?? 1}"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`);
  return `${HEAD}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0">${s.freeze ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ""}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/>`
    + `<cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" style="1" customWidth="1"/>`).join("")}</cols>`
    + `<sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((c, j) => cell(c, i, j)).join("")}</row>`).join("")}</sheetData>`
    + (s.drops?.length ? `<dataValidations count="${s.drops.length}">${s.drops.map((d) => `<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="${colName(d.at)}2:${colName(d.at)}${PASTE.rows + 1}"><formula1>${esc(d.ref)}</formula1></dataValidation>`).join("")}</dataValidations>` : "")
    + "</worksheet>";
}
/** 칸의 이름 · 고르는 값의 길이로 폭을 — 한글은 두 칸 */
const width = (...t: string[]) => Math.min(44, Math.max(9, ...t.map((s) => [...s].reduce((n, c) => n + (c.charCodeAt(0) > 0x2e7f ? 2 : 1), 0) + 3)));

export function formOf(kind: ListKind, c: ListCtx, when: Date = new Date()): Uint8Array {
  const tables = tablesOf(kind, c);
  const at = { c, d: {}, r: {} };
  const list = (x: PasteCol): readonly string[] => x.form ?? (x.opts?.(at) ?? []).map((o) => o.n);
  const names = sheetNames([...tables.map((t) => t.l), PA.x.help, PA.x.pick]);
  const pickAt = names[names.length - 1]!;
  // 같은 목록(아이템 이름 …)은 한 번만 적어요
  const lists: { head: string; v: readonly string[]; key: string }[] = [];
  const refOf = (x: PasteCol): string => {
    const v = list(x);
    if (!v.length) return "";
    const key = v.join("\n");
    let i = lists.findIndex((l) => l.key === key);
    if (i < 0) i = lists.push({ head: x.l, v, key }) - 1;
    return `'${pickAt}'!$${colName(i)}$2:$${colName(i)}$${v.length + 1}`;
  };
  const sheets: Sheet[] = tables.map((t, i) => ({
    name: names[i]!, freeze: true, rows: [t.cols.map((x) => ({ v: x.l, s: x.need ? 3 : 2 }))], widths: t.cols.map((x) => width(x.l, ...list(x).slice(0, 5))),
    drops: t.cols.flatMap((x, j) => { const ref = refOf(x); return ref ? [{ at: j, ref }] : []; }),
  }));
  sheets.push({
    name: names[tables.length]!, widths: [28, 28, 48, 28],
    rows: [...PA.x.tip.map((v) => [{ v, s: 4 }]), [{ v: "" }], PA.x.heads.map((v) => ({ v, s: 2 })), ...tables.flatMap((t) => t.cols.map((x) => [{ v: t.l }, { v: x.l }, { v: `${x.need ? PA.help.need : PA.help.may} · ${x.help(at)}` }, { v: x.ex?.(at) ?? "" }]))],
  });
  const tall = Math.max(0, ...lists.map((l) => l.v.length));
  sheets.push({ name: pickAt, freeze: true, widths: lists.length ? lists.map((l) => width(l.head, ...l.v.slice(0, 20))) : [12], rows: [lists.map((l) => ({ v: l.head, s: 2 })), ...Array.from({ length: tall }, (_, r) => lists.map((l) => ({ v: l.v[r] ?? "" })))] });
  const enc = new TextEncoder();
  const file = (name: string, text: string) => ({ name, data: enc.encode(text) });
  const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  return makeZip([
    file("[Content_Types].xml", `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`),
    file("_rels/.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    file("xl/workbook.xml", `${HEAD}<workbook ${NS} xmlns:r="${R}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`),
    file("xl/_rels/workbook.xml.rels", `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${R}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${R}/styles" Target="styles.xml"/></Relationships>`),
    // 모양: 0 기본 · 1 글자 칸 · 2 칸 이름 · 3 꼭 채울 칸의 이름(진하게) · 4 안내
    file("xl/styles.xml", `${HEAD}<styleSheet ${NS}><fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="맑은 고딕"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7E7EA"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FF4A4A55"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="2" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="2" fillId="3" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    ...sheets.map((s, i) => file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s))),
  ], when, { keepPaths: true });
}
