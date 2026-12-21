/**
 * 페어 목록 카드의 칸 이름(시안 5-15 [목록 카드] 탭의 고치는 칸 · 화면 읽기 이름).
 */

export const RECEIPT = { shop: "가게 이름", name: "[페어 이름]", namePh: "[페어 이름]", item: "항목", value: "값", addLine: "+ 줄 추가", edit: "글 고치기", comm: "[커뮤 이름]" } as const;
export const CD = { name: "[페어 이름]", namePh: "[페어 이름]", a: "[캐릭터 A]", aPh: "[캐릭터 A]", b: "[캐릭터 B]", bPh: "[캐릭터 B]", comm: "[커뮤 이름]", date: "날짜" } as const;
export const TICKET = { name: "[페어 이름]", namePh: "[페어 이름]", edit: "글 고치기", who: "[캐릭터 A] · [캐릭터 B]", sub: "[커뮤] / #태그" } as const;
export const OBI = { name: "페어 이름", edit: "글 고치기", small: "[작은 글 · 캐릭터, 날짜, 태그]" } as const;
export const MINIMAL = { name: "[페어 이름]", namePh: "[페어 이름]" } as const;
