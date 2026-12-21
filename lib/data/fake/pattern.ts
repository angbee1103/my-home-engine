/**
 * 가짜 자료의 그림 — 그림 파일 대신 **코드로 그린 무늬**예요(저장소에 그림을 넣지 않음 — 23 문서 7장 4번).
 * 색 · 이름표만 다르게 그려서 앨범 · 원본 보기 · 자르기를 눌러 볼 수 있게 해요.
 * 이름표의 글자는 밖으로 나가는 글이라 꼭 글자로만 넣어요(특수 문자를 바꿈).
 */

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function patternSvg(label: string, hue: number, w: number, h: number): string {
  const a = `hsl(${hue} 45% 72%)`;
  const b = `hsl(${(hue + 40) % 360} 40% 48%)`;
  const c = `hsl(${(hue + 200) % 360} 35% 88%)`;
  const r = Math.round(Math.min(w, h) / 5);
  const fs = Math.max(18, Math.round(Math.min(w, h) / 14));
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    `<rect width="${w}" height="${h}" fill="url(#g)"/>` +
    `<circle cx="${Math.round(w * 0.3)}" cy="${Math.round(h * 0.35)}" r="${r}" fill="${c}" opacity=".75"/>` +
    `<path d="M0 ${Math.round(h * 0.8)} L${Math.round(w * 0.35)} ${Math.round(h * 0.55)} L${Math.round(w * 0.6)} ${Math.round(h * 0.72)} L${w} ${Math.round(h * 0.45)} L${w} ${h} L0 ${h}Z" fill="${b}" opacity=".7"/>` +
    `<rect x="${Math.round(w * 0.06)}" y="${Math.round(h * 0.06)}" width="${Math.round(w * 0.88)}" height="${Math.round(h * 0.88)}" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/>` +
    `<text x="50%" y="${Math.round(h * 0.93)}" text-anchor="middle" font-family="sans-serif" font-size="${fs}" fill="#fff">${esc(label)} · ${w}×${h}</text>` +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * 배경이 투명한 그림 모양(F19 — 스티커 · 대사 캐릭터의 예시). 코드로 그린 단순한 모양이고 사람 그림이 아니에요.
 * 이름표 글자는 넣지 않아요(투명 그림 위에 글자가 떠 보이지 않게) — 대신 <title>에 넣어 표식 낱말 시험이 잡을 수 있게 해요.
 */
export function shapeSvg(shape: "star" | "heart" | "blob" | "cloud", label: string, hue: number, w: number, h: number): string {
  const fill = `hsl(${hue} 62% 66%)`;
  const deep = `hsl(${(hue + 20) % 360} 45% 34%)`;
  const light = `hsl(${hue} 70% 88%)`;
  const body: Record<typeof shape, string> = {
    star: `<path d="M50 6l12.6 27.4 29.9 3.3-22.3 20.2 6.2 29.4L50 71.6 23.6 86.3l6.2-29.4L7.5 36.7l29.9-3.3z" fill="${fill}" stroke="${deep}" stroke-width="4" stroke-linejoin="round"/><circle cx="41" cy="46" r="3.4" fill="${deep}"/><circle cx="59" cy="46" r="3.4" fill="${deep}"/><path d="M43 56q7 6 14 0" fill="none" stroke="${deep}" stroke-width="3" stroke-linecap="round"/>`,
    heart: `<path d="M50 88S8 62 8 34C8 20 19 10 32 10c8 0 14 4 18 10 4-6 10-10 18-10 13 0 24 10 24 24 0 28-42 54-42 54z" fill="${fill}" stroke="${deep}" stroke-width="4" stroke-linejoin="round"/><path d="M26 30q4-8 12-8" fill="none" stroke="${light}" stroke-width="5" stroke-linecap="round"/>`,
    blob: `<path d="M50 8c22 0 38 16 38 40 0 26-16 44-38 44S12 74 12 48C12 24 28 8 50 8z" fill="${fill}" stroke="${deep}" stroke-width="4"/><path d="M24 20l8 12M76 20l-8 12" stroke="${deep}" stroke-width="4" stroke-linecap="round"/><circle cx="38" cy="50" r="5" fill="${deep}"/><circle cx="62" cy="50" r="5" fill="${deep}"/><ellipse cx="30" cy="62" rx="7" ry="4" fill="${light}"/><ellipse cx="70" cy="62" rx="7" ry="4" fill="${light}"/><path d="M44 64q6 6 12 0" fill="none" stroke="${deep}" stroke-width="3.5" stroke-linecap="round"/>`,
    cloud: `<path d="M26 74c-11 0-18-7-18-17s8-17 18-16c2-13 12-21 24-21 13 0 22 8 24 20 11 0 18 8 18 17 0 10-8 17-18 17z" fill="${light}" stroke="${deep}" stroke-width="4" stroke-linejoin="round"/>`,
  };
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 100 ${Math.round((100 * h) / w)}">` +
    `<title>${esc(label)}</title>` +
    body[shape] +
    `</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
