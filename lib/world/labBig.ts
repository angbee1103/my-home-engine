/**
 * 큰 세계 재기(W5-② · D11-W5-1 11-5 ② · D11-W5-2 2장 ②) — 시험용 홈의 GM이 상태 칸 › 연습 › [큰 세계 재기]를 누르면 그 세계에 놓이는 장소 100곳 · 방 30개 · 진입 하나.
 * 지역 · 안쪽 장소 · 내보내기 · 연결된 곳만 · 해금 전 장소가 다 든 모습이에요(지역이 들어간 모습을 재야 뜻이 있어요).
 * 다시 누르면 놓았던 것을 모두 지워요(장소 표시 lab_key가 "big-"로 시작하는 것 · 그 장소의 방 · 표시 lab = "big"인 진입).
 *
 * - 열쇠(key)는 이 파일 안의 이름이에요. 세계에 놓을 때 번호(id)를 새로 받아요.
 * - 장소 · 방 이름은 지어낸 것이에요.
 */

type Raw = Record<string, unknown>;

/** 크기 — 지역 10 · 지역마다 안쪽 장소 5 · 바깥 장소 40(= 100곳) · 방 30(바깥 20 · 지역마다 처음 장소에 1) · 문마다 부르는 횟수 */
export const LAB_BIG = { areas: 10, inner: 5, outer: 40, rooms: 30, calls: 10 } as const;
/** 해금 플래그(세계) · 진입 이름 */
export const LAB_BIG_FLAG = "큰 세계 해금";
export const LAB_BIG_ENTRY = "큰 세계 해금하기";
/** 표시 — 장소 data.lab_key 앞머리 · 진입 data.lab */
export const LAB_BIG_KEY = "big-";
export const LAB_BIG_LAB = "big";

export type BigPlace = { key: string; name: string; data: Raw; isArea: boolean; area: string | null };
export type BigWorld = { places: BigPlace[]; links: { a: string; b: string }[]; rooms: { name: string; place: string }[]; entry: { name: string; data: Raw } };

const T = (id: string, body: string) => ({ id, t: "text", v: { body: [{ t: body }] } });

/** 놓을 것 — place(key) = 그 장소의 번호 · flag = 해금 플래그 번호 · 지역 줄이 앞(안쪽 장소의 바깥 열쇠) */
export function bigWorld(place: (k: string) => string, flag: string, blockId: (s: string) => string): BigWorld {
  const out = (i: number) => `${LAB_BIG_KEY}o${i}`;
  const area = (a: number) => `${LAB_BIG_KEY}a${a}`;
  const inner = (a: number, m: number) => `${LAB_BIG_KEY}a${a}-${m}`;
  const places: BigPlace[] = [];
  for (let a = 1; a <= LAB_BIG.areas; a++) {
    const locked = a === LAB_BIG.areas ? { unlock: "flag", unlock_flag: flag } : {};
    places.push({ key: area(a), name: `구역 ${a}`, isArea: true, area: null, data: { area_start: place(inner(a, 1)), near_only: a <= LAB_BIG.areas / 2, ...locked } });
  }
  for (let i = 1; i <= LAB_BIG.outer; i++) {
    const locked = i === LAB_BIG.outer ? { unlock: "flag", unlock_flag: flag } : {};
    places.push({ key: out(i), name: `거리 ${i}`, isArea: false, area: null, data: { text: `거리 ${i}의 풍경.`, when: "first", ...locked } });
  }
  for (let a = 1; a <= LAB_BIG.areas; a++)
    for (let m = 1; m <= LAB_BIG.inner; m++) {
      // 처음 장소 = 나갈 수 있음 · 끝 장소 = 내보내기(조건이 없어서 내보내지는 않지만 잠글 방을 세는 길을 밟아요)
      const extra = m === 1 ? { can_exit: true } : m === LAB_BIG.inner ? { kick: true, kick_to: place(out(1)) } : {};
      places.push({ key: inner(a, m), name: `구역 ${a}-${m}`, isArea: false, area: area(a), data: { text: `구역 ${a}의 ${m}번째 방.`, ...extra } });
    }
  const links: { a: string; b: string }[] = [];
  for (let i = 1; i < LAB_BIG.outer; i++) links.push({ a: place(out(i)), b: place(out(i + 1)) });
  for (let a = 1; a <= LAB_BIG.areas; a++) {
    links.push({ a: place(out(Math.min(LAB_BIG.outer, a * 4))), b: place(area(a)) });
    for (let m = 1; m < LAB_BIG.inner; m++) links.push({ a: place(inner(a, m)), b: place(inner(a, m + 1)) });
  }
  const rooms: { name: string; place: string }[] = [];
  const outerRooms = LAB_BIG.rooms - LAB_BIG.areas;
  for (let i = 1; i <= outerRooms; i++) rooms.push({ name: `큰 세계 방 ${i}`, place: place(out(i)) });
  for (let a = 1; a <= LAB_BIG.areas; a++) rooms.push({ name: `큰 세계 방 ${outerRooms + a}`, place: place(inner(a, 1)) });
  const entry = {
    name: LAB_BIG_ENTRY,
    data: {
      blocks: [
        { id: blockId("o"), t: "effect", v: { list: [{ k: "place_open", pick: place(out(LAB_BIG.outer)), tg: "me", parts: [], min: null, max: null, unit: "n", dur: "now", cond: "none" }], who: "presser" } },
        T(blockId("t"), "멀리서 길이 하나 열렸다."),
      ],
    },
  };
  return { places, links, rooms, entry };
}
