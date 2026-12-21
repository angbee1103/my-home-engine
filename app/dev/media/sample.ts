/**
 * 확인용 예시 파일 — 폰에서 사진을 찾지 않아도 눌러 볼 수 있게 이 자리에서 만들어요(저장소에 그림 파일을 넣지 않음).
 * - 예시 사진: 코드로 그린 PNG
 * - 너무 큰 사진: UPLOAD_MAX보다 1바이트 큰 빈 파일(올리기 전에 걸려요)
 * - 이름표만 사진인 파일: 글자 파일에 "image/png" 이름표만 붙임(문이 내용을 보고 거절해요)
 */

import { UPLOAD_MAX } from "@/lib/config/limits";

let n = 0;

export async function samplePng(w = 1200, h = 800): Promise<File | null> {
  const no = ++n;
  try {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    if (!g) return null;
    const hue = (no * 67) % 360;
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, `hsl(${hue} 55% 70%)`);
    grad.addColorStop(1, `hsl(${(hue + 60) % 360} 45% 42%)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,.7)";
    g.beginPath();
    g.arc(w * 0.3, h * 0.4, Math.min(w, h) / 5, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.font = `${Math.round(h / 10)}px sans-serif`;
    g.textAlign = "center";
    g.fillText(`예시 사진 ${no}`, w / 2, h * 0.88);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
    return blob ? new File([blob], `예시-사진-${no}.png`, { type: "image/png" }) : null;
  } catch {
    return null;
  }
}

export function tooBigFile(): File {
  return new File([new Uint8Array(UPLOAD_MAX.imageBytes + 1)], "너무-큰-사진.jpg", { type: "image/jpeg" });
}

export function fakeTypeFile(): File {
  return new File(["이 파일은 사진이 아니에요. 이름표만 사진이에요."], "이름표만-사진.png", { type: "image/png" });
}
