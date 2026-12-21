import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * DB가 있어야 도는 시험(tests/db) — `npm run test:db`.
 * 시험용 DB를 매번 새로 만들어 변경 전부 → 시험 자료 → 시험 차례로 돌아요(25 문서 7장 3번 · 실험 28).
 * 한 DB를 같이 쓰니까 파일을 차례로 하나씩 돌려요.
 */
export default defineConfig({
  resolve: {
    alias: {
      "server-only": fileURLToPath(new URL("./tests/stubs/server-only.ts", import.meta.url)),
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    include: ["tests/db/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    globalSetup: ["tests/db/globalSetup.ts"],
    // 서버 문이 쓰는 사진 저장소 = 메모리 저장소(B5 · 진짜 R2에는 닿지 않아요)
    setupFiles: ["tests/db/setupStore.ts"],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
