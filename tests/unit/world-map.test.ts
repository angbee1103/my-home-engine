import { describe, expect, it } from "vitest";
import { PIN_KIND_0, mapFieldsOf, pinLookOf, readMapLook, readPlace } from "@/lib/world/engine/places";
import { checkField } from "@/lib/world/input";
import { MAP_VIEW } from "@/lib/world/limits";
import { ZOOM_1, allLabels, artBox, clampZoom, fitFor, lineOf, pinPx, pinsInView, viewTo, zoomTo } from "@/lib/world/mapView";
import { bigWorld, LAB_BIG, LAB_BIG_300 } from "@/lib/world/labBig";

/** 지도 화면(W5-③-나 · D11-W5-3 15장) — 지도 그림 · 종류 기본 핀 칸 · 크게 보기의 셈 */
describe("지도 그림 · 종류 기본 핀(세계 설정 › 지도)", () => {
  it("처음 값 = 그림 없음 · 일반 청록 원 · 베이스캠프 초록 네모 · 위험 지역 빨강 마름모", () => {
    expect(readMapLook({})).toEqual({ pic: null, pins: PIN_KIND_0 });
    expect(PIN_KIND_0).toEqual({ normal: { c: "#3fb8c8", s: "circle" }, camp: { c: "#3c8d5a", s: "square" }, danger: { c: "#c0563f", s: "diamond" } });
  });
  it("틀린 값은 처음 값 · 파일 번호 모양만", () => {
    const l = readMapLook({ map: { pic: { file: "../etc" }, pins: { normal: { c: "red", s: "star" }, camp: { c: "#ABCDEF", s: "heart" } } } });
    expect(l.pic).toBeNull();
    expect(l.pins.normal).toEqual(PIN_KIND_0.normal);
    expect(l.pins.camp).toEqual({ c: "#abcdef", s: "heart" });
    expect(readMapLook({ map: { pic: { file: "f_1-a" } } }).pic).toBe("f_1-a");
  });
  it("장소의 핀 = 이 장소만 따로 정한 것 → 없으면 종류 기본", () => {
    const p = readPlace({ id: "p1", name: "가", kind: "camp", ord: 0, rev: 1, data: { pin: { x: 10, y: 20 } } });
    expect(pinLookOf(p, PIN_KIND_0)).toEqual(PIN_KIND_0.camp);
    const q = readPlace({ id: "p2", name: "나", kind: "camp", ord: 0, rev: 1, data: { pin: { c: "#112233", s: "cross" } } });
    expect(pinLookOf(q, PIN_KIND_0)).toEqual({ c: "#112233", s: "cross" });
  });
  it("세계 설정 칸 검사 — 그림 · 핀은 없으면 그대로 두고, 있으면 모양을 봐요", () => {
    const base = { linkOnly: false, start: "", nearOnly: false };
    expect(checkField("map", base)?.value).toEqual(base);
    expect(checkField("map", { ...base, pic: { file: "abc" } })?.value).toEqual({ ...base, pic: { file: "abc" } });
    expect(checkField("map", { ...base, pic: null })?.value).toEqual({ ...base, pic: null });
    expect(checkField("map", { ...base, pic: { file: "a b" } })).toBeNull();
    expect(checkField("map", { ...base, pic: { file: "a", album_post: "b" } })).toBeNull();
    expect(checkField("map", { ...base, pins: PIN_KIND_0 })?.value).toEqual({ ...base, pins: PIN_KIND_0 });
    expect(checkField("map", { ...base, pins: { ...PIN_KIND_0, camp: { c: "#FFF", s: "square" } } })).toBeNull();
    expect(checkField("map", { ...base, pins: { normal: PIN_KIND_0.normal } })).toBeNull();
    expect(checkField("map", { ...base, pins: { ...PIN_KIND_0, normal: { c: "#000000", s: "star" } } })).toBeNull();
    expect(checkField("map", { ...base, extra: 1 })).toBeNull();
    expect(mapFieldsOf(null)).toEqual({ ...base, pic: null, pins: PIN_KIND_0 });
  });
});

describe("크게 보기의 셈", () => {
  const vp = { w: 820, h: 560 };
  it("그림은 비율 그대로 칸 안에(contain)", () => {
    expect(artBox(vp, MAP_VIEW.auto)).toEqual({ w: 820, h: 820 / MAP_VIEW.auto });
    const tall = artBox(vp, 0.5);
    expect(tall.h).toBe(560);
    expect(tall.w).toBe(280);
    expect(artBox({ w: 0, h: 0 }, 1)).toEqual({ w: 0, h: 0 });
  });
  it("확대는 1 ~ 4배 · 1배면 늘 가운데 · 칸 밖으로 못 옮김", () => {
    const art = artBox(vp, MAP_VIEW.auto);
    expect(clampZoom({ z: 1, x: 300, y: 300 }, art, vp)).toEqual(ZOOM_1);
    expect(clampZoom({ z: 9, x: 0, y: 0 }, art, vp).z).toBe(4);
    const m = clampZoom({ z: 2, x: 9999, y: -9999 }, art, vp);
    expect(m.x).toBe((art.w * 2 - vp.w) / 2);
    expect(m.y).toBe(-((art.h * 2 - vp.h) / 2));
    // 가운데를 축으로 두 번 키웠다 두 번 줄이면 처음 자리
    const z = zoomTo(zoomTo(ZOOM_1, 1.4, art, vp), 1.96, art, vp);
    expect(z.z).toBeCloseTo(1.96);
    expect(zoomTo(z, 1, art, vp)).toEqual(ZOOM_1);
  });
  it("그 자리로 — (cx, cy)%가 칸 가운데에", () => {
    const art = artBox(vp, MAP_VIEW.auto);
    const m = viewTo(2, 75, 50, art, vp);
    expect(m.x).toBeCloseTo(-0.25 * art.w * 2);
    expect(pinsInView([{ id: "a", x: 75, y: 50 }, { id: "b", x: 5, y: 50 }], m, art, vp).map((p) => p.id)).toEqual(["a"]);
  });
  it("첫 화면 — 핀 12개 이하면 전체 · 많으면 지금 장소 + 가까운 6곳 · 연결된 곳만이면 이어진 곳(8곳까지) · 최대 4배", () => {
    const few = Array.from({ length: 12 }, (_, i) => ({ id: `p${i}`, x: 5 + i * 7, y: 50 }));
    expect(fitFor(few, "p0", MAP_VIEW.auto, null)).toEqual({ z: 1, cx: 50, cy: 50 });
    const many = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, x: 2 + (i % 10) * 10, y: 3 + Math.floor(i / 10) * 10 }));
    const f = fitFor(many, "p55", MAP_VIEW.auto, null);
    expect(f.z).toBeGreaterThan(1);
    expect(f.z).toBeLessThanOrEqual(4);
    expect(Math.abs(f.cx - 52)).toBeLessThan(15);
    const g = fitFor(many, "p0", MAP_VIEW.auto, ["p99"]);
    expect(g.cx).toBeCloseTo((2 + 92) / 2);
    expect(fitFor(many, "없는", MAP_VIEW.auto, null)).toEqual({ z: 1, cx: 50, cy: 50 });
  });
  it("이름표 — 보는 칸 안 핀이 24개 넘으면 줄임(확정 2026-12-21)", () => {
    expect(allLabels(MAP_VIEW.labels)).toBe(true);
    expect(allLabels(MAP_VIEW.labels + 1)).toBe(false);
  });
  it("핀 크기 50 ~ 300% · 선의 길이 · 각도", () => {
    expect(pinPx(100)).toBe(MAP_VIEW.pin);
    expect(pinPx(10)).toBe(Math.round(MAP_VIEW.pin / 2));
    expect(pinPx(999)).toBe(MAP_VIEW.pin * 3);
    expect(lineOf({ x: 10, y: 50 }, { x: 30, y: 50 }, 2)).toEqual({ left: 10, top: 50, len: 20, deg: 0 });
    expect(lineOf({ x: 10, y: 10 }, { x: 10, y: 30 }, 2).len).toBe(10);
  });
});

describe("큰 세계 재기 — 핀 자리 · 300곳 판", () => {
  const ids = (k: string) => `id-${k}`;
  it("100곳 · 300곳 모두 핀 자리가 칸 안 · 바깥 겹은 겹치지 않아요", () => {
    for (const size of [LAB_BIG, LAB_BIG_300]) {
      const w = bigWorld(ids, "f", (s) => s, size);
      expect(w.places.length).toBe(size.areas * (size.inner + 1) + size.outer);
      const outer = w.places.filter((p) => p.area === null).map((p) => readPlace({ id: ids(p.key), name: p.name, kind: "normal", ord: 0, rev: 1, data: p.data, is_area: p.isArea }));
      for (const p of outer) {
        expect(p.pin.x).toBeGreaterThanOrEqual(2);
        expect(p.pin.x).toBeLessThanOrEqual(98);
        expect(p.pin.y).toBeGreaterThanOrEqual(3);
        expect(p.pin.y).toBeLessThanOrEqual(97);
      }
      expect(new Set(outer.map((p) => `${p.pin.x},${p.pin.y}`)).size).toBe(outer.length);
      expect(w.rooms.length).toBe(LAB_BIG.rooms);
    }
    expect(LAB_BIG_300.areas * (LAB_BIG_300.inner + 1) + LAB_BIG_300.outer).toBe(300);
  });
});
