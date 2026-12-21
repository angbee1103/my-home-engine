/**
 * DB 시험 돌리기 — `npm run test:db`.
 *
 * - TEST_DATABASE_URL이 있으면(자동 시험) 그 DB로 바로 돌려요.
 * - 없으면(작업 공간) 이 컴퓨터에 깔린 PostgreSQL로 임시 DB를 띄워서 돌려요(/tmp 아래 · 끝나도 띄워 둬서 다음에 빨라요).
 *   PostgreSQL이 안 깔려 있으면 까닭을 알려 주고 멈춰요. 시험은 매번 그 안에 새 DB를 만들었다 지워요.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { userInfo } from "node:os";

const PORT = 54329;
const DIR = "/tmp/v2pg";

function findBin() {
  const base = "/usr/lib/postgresql";
  if (existsSync(base)) {
    const v = readdirSync(base).sort((a, b) => Number(b) - Number(a))[0];
    if (v && existsSync(`${base}/${v}/bin/pg_ctl`)) return `${base}/${v}/bin`;
  }
  try {
    return execFileSync("pg_config", ["--bindir"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

function localUrl() {
  const bin = findBin();
  if (!bin) {
    console.error("이 컴퓨터에 PostgreSQL이 없어요. TEST_DATABASE_URL에 시험용 DB 주소를 넣거나, 자동 시험(GitHub Actions)의 결과를 봐 주세요.");
    process.exit(1);
  }
  // 관리자(root)로는 DB를 띄울 수 없어서 postgres 사용자로 바꿔 띄워요
  const asPg = (cmd, args) => (userInfo().uid === 0 ? spawnSync("runuser", ["-u", "postgres", "--", cmd, ...args], { stdio: "pipe" }) : spawnSync(cmd, args, { stdio: "pipe" }));
  if (!existsSync(`${DIR}/data/PG_VERSION`)) {
    mkdirSync(DIR, { recursive: true });
    if (userInfo().uid === 0) spawnSync("chown", ["postgres:postgres", DIR]);
    const r = asPg(`${bin}/initdb`, ["-D", `${DIR}/data`, "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
    if (r.status !== 0) {
      console.error(String(r.stderr));
      process.exit(1);
    }
  }
  if (asPg(`${bin}/pg_ctl`, ["-D", `${DIR}/data`, "status"]).status !== 0) {
    const r = asPg(`${bin}/pg_ctl`, ["-D", `${DIR}/data`, "-o", `-p ${PORT} -c listen_addresses=127.0.0.1 -c unix_socket_directories=${DIR}`, "-l", `${DIR}/pg.log`, "-w", "start"]);
    if (r.status !== 0) {
      console.error(String(r.stderr));
      process.exit(1);
    }
  }
  return `postgres://postgres@127.0.0.1:${PORT}/postgres`;
}

const env = { ...process.env, TEST_DATABASE_URL: process.env.TEST_DATABASE_URL || localUrl() };
const r = spawnSync("npx", ["vitest", "run", "--config", "vitest.db.config.mts", ...process.argv.slice(2)], { stdio: "inherit", env });
process.exit(r.status ?? 1);
