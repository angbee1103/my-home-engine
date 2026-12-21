/**
 * 조사 붙이는 함수 — 이름 · 제목 뒤의 조사는 이 함수 하나로만 붙여요(D4 3-3 · R9 ⑤).
 *
 * - 마지막 글자의 받침을 보고 둘 가운데 하나만 붙여요. "(으)로" · "을(를)"은 화면에 쓰지 않아요.
 * - 숫자 · 영어로 끝나면 읽는 소리로 봐요("3" = 삼 → 받침 있음 · "L" = 엘 → ㄹ 받침).
 * - 끝에 붙은 괄호 · 따옴표 · 문장 부호는 건너뛰고 그 앞 글자를 봐요("「봄」" → 봄).
 * - 읽는 소리를 알 수 없는 글자(이모지 · 기호뿐)는 받침이 없는 쪽으로 봐요.
 *
 * 쓰는 법: `withJosa("사진첩", "을/를")` → "사진첩을" · `josa("메모", "이/가")` → "가"
 */

export type JosaPair = "을/를" | "이/가" | "은/는" | "와/과" | "으로/로" | "이나/나" | "이랑/랑" | "아/야" | "이에요/예요" | "이라고/라고";

/** 받침 모양: none = 받침 없음 · rieul = ㄹ 받침 · other = 그 밖의 받침 */
type Coda = "none" | "rieul" | "other";

const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const RIEUL_INDEX = 8; // 종성 ㄹ

/** 끝에서 건너뛸 글자: 빈칸 · 괄호 · 따옴표 · 문장 부호 */
const SKIP = /[\s)\]}>"'`’”」』》〉】〕.,!?~…·:;\-_/\\*#]/u;

function hangulCoda(ch: string): Coda {
  const code = ch.charCodeAt(0);
  const jong = (code - HANGUL_START) % 28;
  if (jong === 0) return "none";
  return jong === RIEUL_INDEX ? "rieul" : "other";
}

/** 숫자 0 ~ 9를 읽은 소리의 받침 */
const DIGIT_CODA: Record<string, Coda> = {
  "0": "other", // 영
  "1": "rieul", // 일
  "2": "none", // 이
  "3": "other", // 삼
  "4": "none", // 사
  "5": "none", // 오
  "6": "other", // 육
  "7": "rieul", // 칠
  "8": "rieul", // 팔
  "9": "none", // 구
};

/**
 * 숫자의 끝소리. 0으로 끝나면 자리 이름으로 읽어요 — 십(ㅂ) · 백(ㄱ) · 천(ㄴ) · 만(ㄴ) · 억(ㄱ)은
 * 모두 ㄹ이 아닌 받침이에요. "0"만 있으면 "영"(ㅇ 받침).
 */
function numberCoda(digits: string): Coda {
  const last = digits[digits.length - 1] ?? "0";
  if (last !== "0" || /^0+$/.test(digits)) return DIGIT_CODA[last] ?? "none";
  return "other";
}

/** 영어 글자 하나를 읽은 소리(엘 · 엠 · 엔 · 알만 받침이 있어요) */
const LETTER_CODA: Record<string, Coda> = { l: "rieul", m: "other", n: "other", r: "rieul" };

/**
 * 영어 낱말의 끝소리 — 흔한 읽기를 따라요(완벽하지 않아요).
 * 대문자만 있는 줄임말(TRPG · OST)은 글자 이름으로 읽어요.
 */
function latinCoda(word: string): Coda {
  const tail = /[A-Za-z]+$/.exec(word)?.[0] ?? "";
  if (!tail) return "none";
  if (tail.length <= 4 && tail === tail.toUpperCase()) {
    return LETTER_CODA[tail[tail.length - 1]!.toLowerCase()] ?? "none";
  }
  const w = tail.toLowerCase();
  if (/(ng|m|n)$/.test(w)) return "other"; // room · moon · song
  if (/(le|l)$/.test(w)) return "rieul"; // apple · cool
  if (/(ck|k|p|t|b|d|g|c)$/.test(w)) return "other"; // book · cat · bed · log
  return "none"; // home · tea · star · day …
}

/** 낱말의 마지막 소리가 받침으로 끝나는지 */
export function codaOf(word: string): Coda {
  const chars = Array.from(word);
  let i = chars.length - 1;
  while (i >= 0 && SKIP.test(chars[i]!)) i--;
  if (i < 0) return "none";
  const ch = chars[i]!;
  const code = ch.charCodeAt(0);
  if (code >= HANGUL_START && code <= HANGUL_END) return hangulCoda(ch);
  if (/[0-9]/.test(ch)) {
    let j = i;
    while (j > 0 && /[0-9]/.test(chars[j - 1]!)) j--;
    return numberCoda(chars.slice(j, i + 1).join(""));
  }
  if (/[A-Za-z]/.test(ch)) return latinCoda(chars.slice(0, i + 1).join(""));
  return "none";
}

/** 받침이 있을 때 · 없을 때의 조사("와/과"만 받침 없는 쪽이 앞에 와요) */
const FORMS: Record<JosaPair, { withCoda: string; without: string }> = {
  "을/를": { withCoda: "을", without: "를" },
  "이/가": { withCoda: "이", without: "가" },
  "은/는": { withCoda: "은", without: "는" },
  "와/과": { withCoda: "과", without: "와" },
  "으로/로": { withCoda: "으로", without: "로" },
  "이나/나": { withCoda: "이나", without: "나" },
  "이랑/랑": { withCoda: "이랑", without: "랑" },
  "아/야": { withCoda: "아", without: "야" },
  "이에요/예요": { withCoda: "이에요", without: "예요" },
  "이라고/라고": { withCoda: "이라고", without: "라고" },
};

/** 받침에 맞는 조사 하나만 돌려줘요 */
export function josa(word: string, pair: JosaPair): string {
  const { withCoda, without } = FORMS[pair];
  const coda = codaOf(word);
  if (pair === "으로/로") return coda === "other" ? withCoda : without; // ㄹ 받침은 "로"
  return coda === "none" ? without : withCoda;
}

/** 낱말 + 조사 */
export function withJosa(word: string, pair: JosaPair): string {
  return word + josa(word, pair);
}
