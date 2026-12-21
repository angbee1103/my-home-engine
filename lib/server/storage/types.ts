import "server-only";

/**
 * 저장소(R2) 한 벌의 모양(D10-B5) — 서버 문은 이 모양으로만 저장소를 다뤄요.
 * 진짜는 lib/server/storage/r2.ts(R2의 S3 길), 시험은 tests/db의 메모리 저장소(같은 서명 확인을 흉내 냄).
 *
 * 통 둘(D8 3-1):
 * - pub = 공개 통 — 꾸밈 그림만(주소를 아는 누구나).
 * - priv = 비공개 통 — 글 사진 · 디데이 · 임시 파일 · 자동 백업(아무도 직접 못 열고, 서버가 준 잠깐 쓰는 주소로만).
 * 통의 진짜 이름은 환경 값에만 있어요. 문은 "pub" · "priv"로만 불러요.
 */
export type BucketRole = "pub" | "priv";

export type PutOptions = {
  /** 저장해 둘 파일 종류(서버가 정한 값 — 브라우저가 보낸 이름표가 아니에요 · X1-76) */
  type: string;
  /** 받을 때의 이름(원본 내려받기 — `attachment; filename*=…`) */
  disposition?: string;
  cacheControl?: string;
};

export type Got = { bytes: Uint8Array; type: string | null };

export type Store = {
  /**
   * 브라우저가 임시 자리에 바로 올리는 주소(D8 3-2 1 · 2번). 파일 종류 · 크기를 서명에 묶어요(X1-74) —
   * 다른 크기 · 다른 종류로 보내면 저장소가 거절해요(되는지는 실험 17 · 받은 뒤 서버가 크기를 한 번 더 봐요).
   */
  presignPut(bucket: BucketRole, key: string, opt: { type: string; bytes: number; ttlSec: number; date: Date }): string;
  /** 잠깐 쓰는 읽기 주소 — date = 서명한 때(시간 창의 처음 · R9) */
  presignGet(bucket: BucketRole, key: string, opt: { ttlSec: number; date: Date }): string;
  /** 공개 통의 고정 주소(공개 주소를 정해 둔 홈만 · 없으면 null — 그때는 공개 통도 잠깐 쓰는 주소로) */
  publicUrl(key: string): string | null;
  /** 파일 하나를 받아요(없으면 null). max보다 크면 받다가 멈추고 null(서버 메모리를 지키려고) */
  get(bucket: BucketRole, key: string, max: number): Promise<Got | null>;
  put(bucket: BucketRole, key: string, bytes: Uint8Array, opt: PutOptions): Promise<void>;
  /** 저장소 안에서 베끼기(통을 건너도 됨 — 꾸밈 그림을 공개 통으로) */
  copy(from: { bucket: BucketRole; key: string }, to: { bucket: BucketRole; key: string }): Promise<void>;
  /** 지우기(없는 것은 그냥 지나감) */
  remove(bucket: BucketRole, keys: string[]): Promise<void>;
  /** 자리 목록(앞 글자로) — 떠도는 파일 정리(B14) · 시험(S4) */
  list(bucket: BucketRole, prefix: string, max: number): Promise<string[]>;
  /**
   * 자리 목록 + 크기 · 마지막으로 쓴 때(B14 — 날마다 도는 일의 저장 공간 크기 · 떠도는 파일 정리). 다 못 훑었으면 more = true.
   * 목록 한 번에 1,000개씩(R2의 목록 요청 = 쓰기류 요청 · 한 달 100만 번 무료 — 24 문서 2장 G).
   */
  scan(bucket: BucketRole, prefix: string, max: number): Promise<{ items: ScanItem[]; more: boolean }>;
};

export type ScanItem = { key: string; bytes: number; at: Date };
