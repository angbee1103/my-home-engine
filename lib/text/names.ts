/**
 * 이름 정리 — 닉네임(F6) · 손님 이름(F7)의 "같은 이름"을 견주기 전에(X1-79 · 사칭 막기).
 *
 * - `cleanName`: 저장하고 보여 줄 모양. 글자 모양을 맞추고(NFKC — 전각 글자 · 반각 한글을 보통 글자로),
 *   안 보이는 글자(폭 없는 빈칸 · 방향 바꾸기 · 조종 글자)를 빼고, 빈칸을 하나로 줄이고 앞뒤를 다듬어요.
 * - `nameKey`: 견주기만 하는 모양(저장 안 함). cleanName에 더해 빈칸을 다 빼고, 대소문자를 맞추고,
 *   **닮은 글자**(키릴 · 그리스 글자가 라틴 글자처럼 보이는 것, 0과 o, 1 · i와 l)를 하나로 모아요.
 *   그래서 "Ari" · "ari" · "Аri"(키릴 А) · "a r i" · "A​ri"(폭 없는 빈칸)는 모두 같은 이름이에요.
 * - 진짜 검사는 문(서버)에서 해요. 화면은 같은 함수로 미리 알려 줄 뿐이에요.
 */

/** 안 보이는 글자: 조종 글자 · 폭 없는 빈칸 · 방향 바꾸기 · 한글 채움 글자 · 글자 이음 */
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\uffa0]/gu;

/** 빈칸으로 보이는 글자(NFKC가 못 바꾸는 것까지) → 보통 빈칸 */
const SPACES = /[\s\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]+/gu;

/** 닮은 글자 → 라틴 소문자(견주기에만 써요) */
const LOOKALIKE: Record<string, string> = {
  // 키릴
  а: "a", в: "b", е: "e", ё: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ї: "i", ј: "j", ѕ: "s", ԁ: "d", ԛ: "q", ԝ: "w", һ: "h", ӏ: "l",
  // 그리스
  α: "a", β: "b", ε: "e", η: "n", ι: "i", κ: "k", μ: "u", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x", ω: "w", ζ: "z",
  // 숫자 · 기호
  "0": "o", "1": "l", i: "l", "|": "l", "5": "s", $: "s", "@": "a",
};

export function cleanName(raw: string): string {
  return raw.normalize("NFKC").replace(INVISIBLE, "").replace(SPACES, " ").trim();
}

export function nameKey(raw: string): string {
  const base = cleanName(raw).replace(/ /g, "").toLowerCase();
  let out = "";
  for (const ch of base) out += LOOKALIKE[ch] ?? ch;
  return out;
}

/** 두 이름이 "같은 이름"인가(사칭 막기) */
export function sameName(a: string, b: string): boolean {
  return nameKey(a) === nameKey(b);
}
