/**
 * 캘린더 공휴일 표(F17 ② 확인 · 5장 1번 "(나) 몇 년치 표를 미리 넣기").
 *
 * - 양력 고정 공휴일 + 음력 공휴일(설 연휴 3일 · 부처님오신날 · 추석 연휴 3일)의 양력 날짜 표 + 선거일 · 임시공휴일 표.
 * - 대체공휴일은 규칙으로 셈해요(「관공서의 공휴일에 관한 규정」 제3조):
 *   · 설 · 추석 연휴가 일요일이나 다른 공휴일과 겹치면 → 연휴 다음의 첫 평일(공휴일이 아닌 날)
 *   · 어린이날이 토 · 일이나 다른 공휴일과 겹치면 → 다음 첫 평일
 *   · 삼일절 · 광복절 · 개천절 · 한글날 · 부처님오신날 · 성탄절 · 노동절 · 제헌절이 토 · 일과 겹치면 → 다음 첫 평일
 *   · 신정 · 현충일 · 선거일 · 임시공휴일은 대체공휴일이 없어요.
 * - 노동절(5월 1일) · 제헌절(7월 17일)은 2026년부터 공휴일(공휴일에 관한 법률 개정 · 대통령령 제36290호).
 * - 음력 날짜는 한국천문연구원 음양력 자료 기준이에요. 표에 없는 해는 양력 고정 공휴일과 그 대체공휴일만 보여요.
 *   표를 늘릴 때는 우주항공청 "월력요항"(해마다 6월 발표)으로 맞춰 보고 시험(door-f17b)의 해마다 목록도 같이 고쳐요.
 * - 대조한 공식 목록: 2024 ~ 2027(월력요항) — 시험이 이 해들의 목록과 똑같은지 봐요.
 */

type Sub = "none" | "weekend" | "sunOrOverlap" | "weekendOrOverlap";
type Fixed = { md: string; name: string; sub: Sub; from?: number };

const FIXED: readonly Fixed[] = [
  { md: "01-01", name: "신정", sub: "none" },
  { md: "03-01", name: "삼일절", sub: "weekend" },
  { md: "05-01", name: "노동절", sub: "weekend", from: 2026 },
  { md: "05-05", name: "어린이날", sub: "weekendOrOverlap" },
  { md: "06-06", name: "현충일", sub: "none" },
  { md: "07-17", name: "제헌절", sub: "weekend", from: 2026 },
  { md: "08-15", name: "광복절", sub: "weekend" },
  { md: "10-03", name: "개천절", sub: "weekend" },
  { md: "10-09", name: "한글날", sub: "weekend" },
  { md: "12-25", name: "성탄절", sub: "weekend" },
];

/** 음력 공휴일의 양력 날짜(설날 · 부처님오신날 · 추석 당일 — 설 · 추석은 앞뒤 하루씩 같이 쉬어요) */
export const LUNAR: Readonly<Record<number, { seol: string; buddha: string; chuseok: string }>> = {
  2023: { seol: "01-22", buddha: "05-27", chuseok: "09-29" },
  2024: { seol: "02-10", buddha: "05-15", chuseok: "09-17" },
  2025: { seol: "01-29", buddha: "05-05", chuseok: "10-06" },
  2026: { seol: "02-17", buddha: "05-24", chuseok: "09-25" },
  2027: { seol: "02-07", buddha: "05-13", chuseok: "09-15" },
  2028: { seol: "01-27", buddha: "05-02", chuseok: "10-03" },
  2029: { seol: "02-13", buddha: "05-20", chuseok: "09-22" },
  2030: { seol: "02-03", buddha: "05-09", chuseok: "09-12" },
  2031: { seol: "01-23", buddha: "05-28", chuseok: "10-01" },
};

/** 선거일 · 임시공휴일(대체공휴일 없음). 앞으로의 선거일은 법이 정한 날(국회의원 선거 = 임기 끝나기 50일 전 뒤 첫 수요일) */
export const EXTRA: Readonly<Record<string, string>> = {
  "2023-10-02": "임시공휴일",
  "2024-04-10": "국회의원 선거일",
  "2024-10-01": "임시공휴일(국군의 날)",
  "2025-01-27": "임시공휴일",
  "2025-06-03": "대통령 선거일",
  "2026-06-03": "지방선거일",
  "2028-04-12": "국회의원 선거일",
};

const pad = (n: number) => String(n).padStart(2, "0");
const toDk = (t: Date) => `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
const shift = (dk: string, d: number) => {
  const t = new Date(`${dk}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + d);
  return toDk(t);
};
const dow = (dk: string) => new Date(`${dk}T00:00:00Z`).getUTCDay();

type Day = { name: string; sub: Sub };

const cache = new Map<number, ReadonlyMap<string, string>>();

/** 그해의 공휴일(날짜 → 이름 · 겹치면 " · "로 이어요) */
export function holidaysOf(year: number): ReadonlyMap<string, string> {
  const hit = cache.get(year);
  if (hit) return hit;
  const days = new Map<string, Day[]>();
  const add = (dk: string, name: string, sub: Sub) => days.set(dk, [...(days.get(dk) ?? []), { name, sub }]);

  for (const f of FIXED) if (!f.from || year >= f.from) add(`${year}-${f.md}`, f.name, f.sub);
  const lu = LUNAR[year];
  if (lu) {
    for (const [md, name] of [
      [lu.seol, "설날"],
      [lu.chuseok, "추석"],
    ] as const) {
      const dk = `${year}-${md}`;
      add(shift(dk, -1), `${name} 연휴`, "sunOrOverlap");
      add(dk, name, "sunOrOverlap");
      add(shift(dk, 1), `${name} 연휴`, "sunOrOverlap");
    }
    add(`${year}-${lu.buddha}`, "부처님오신날", "weekend");
  }
  for (const [dk, name] of Object.entries(EXTRA)) if (dk.startsWith(`${year}-`)) add(dk, name, "none");

  // 대체공휴일이 필요한 날(날짜마다 하루)
  const need: string[] = [];
  for (const [dk, list] of days) {
    const w = dow(dk);
    const weekend = w === 0 || w === 6;
    const overlap = list.length > 1;
    const hit = list.some((x) =>
      x.sub === "weekend" ? weekend : x.sub === "weekendOrOverlap" ? weekend || overlap : x.sub === "sunOrOverlap" ? w === 0 || overlap : false,
    );
    if (hit) need.push(dk);
  }
  need.sort();
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const [dk, list] of days) out.set(dk, list.map((x) => x.name).join(" · "));
  for (const dk of need) {
    let d = shift(dk, 1);
    for (let k = 0; k < 14; k++, d = shift(d, 1)) {
      const w = dow(d);
      if (w === 0 || w === 6 || days.has(d) || taken.has(d)) continue;
      break;
    }
    taken.add(d);
    out.set(d, "대체공휴일");
  }
  const sorted = new Map([...out].sort(([a], [b]) => (a < b ? -1 : 1)));
  cache.set(year, sorted);
  return sorted;
}

/** 그날의 공휴일 이름(없으면 null) */
export function holidayOf(dk: string): string | null {
  const y = Number(dk.slice(0, 4));
  if (!Number.isInteger(y)) return null;
  return holidaysOf(y).get(dk) ?? null;
}
