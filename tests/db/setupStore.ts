import { _setStorageForTests } from "@/lib/server/storage";
import { memoryStore } from "./memStore";

/**
 * DB 시험 파일마다 새 시험용 저장소(메모리)를 끼워요(B5) — 서버 문이 `ctx.store()`로 받는 저장소.
 * 사진을 다루는 시험(files.test.ts)은 자기 저장소를 따로 끼워 안을 들여다봐요.
 */
_setStorageForTests(memoryStore());
