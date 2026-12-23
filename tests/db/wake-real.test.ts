import { createServer, type IncomingMessage, type Server } from "node:http";
import { networkInterfaces } from "node:os";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { wakeResponse } from "@/lib/world/server/wake";
import { connect } from "./helpers";

/**
 * 진짜 pg_cron · pg_net으로 하는 시험(W7-③ · D11-W7-3) — 두 확장이 있는 DB(자동 시험의 Supabase 묶음)에서만 돌아요.
 * 변경 파일(0040)이 켠 예약이 1분 안에 이 시험의 서버를 부르는지 · 비밀 값이 맞는지 · 우리 길이 "닿음"을 적는지 · 끄면 예약이 사라지는지.
 */
const sql = connect(3);
const has = (await sql`select 1 from pg_available_extensions where name in ('pg_cron', 'pg_net')`).length === 2;
const KEY = "wake-real-key-0123456789-abcdefghijk";

let server: Server;
const asked: { path: string; method: string; auth: string }[] = [];
const st = async () => (await sql`select st, url, hit_at, miss from app.w_wake where id = 1`)[0]!;
const jobs = async () => (await sql`select jobname from cron.job where jobname like 'w_wake%' order by 1`).map((r) => r.jobname as string);
/** 묶음 안(도커)에서 이 컴퓨터로 닿는 주소 */
const hostIp = () => Object.values(networkInterfaces()).flatMap((l) => l ?? []).find((a) => a.family === "IPv4" && !a.internal)!.address;

beforeAll(async () => {
  if (!has) return;
  await sql`insert into app.home_secrets (name, value) values ('wake_key', ${KEY}) on conflict (name) do update set value = ${KEY}`;
  server = createServer((req: IncomingMessage, res) => {
    asked.push({ path: req.url ?? "", method: req.method ?? "", auth: req.headers.authorization ?? "" });
    void wakeResponse(new Request("http://localhost/api/cron/world", { method: "POST", headers: { authorization: req.headers.authorization ?? "" } }), { db: () => sql as never, log: () => undefined, background: () => undefined }).then(async (r) => {
      res.statusCode = r.status;
      res.end(await r.text());
    });
  });
  await new Promise<void>((r) => server.listen(0, "0.0.0.0", () => r()));
});
afterAll(async () => {
  if (has) {
    await sql`select app.w_wake_setup(null)`;
    await sql`delete from app.home_secrets where name = 'wake_key'`;
    await sql`update app.w_wake set url = null, st = 'off', asked_at = null, hit_at = null, miss = 0`;
    await new Promise((r) => server.close(r));
  }
  await sql.end();
});

describe.skipIf(!has)("1분 예약 — 진짜 Supabase", () => {
  it("켜면 1분 안에 이 홈을 비밀 값과 같이 부르고 · 닿은 때가 남고 · 끄면 예약이 사라져요", async () => {
    const url = `http://${hostIp()}:${(server.address() as AddressInfo).port}`;
    expect((await sql`select app.w_wake_setup(${url}) as r`)[0]!.r).toBe("ok");
    expect((await sql`select app.w_wake_setup(${url}) as r`)[0]!.r).toBe("ok");
    expect(await jobs()).toEqual(["w_wake", "w_wake_tidy"]);
    for (let i = 0; i < 150 && !(await st()).hit_at; i++) await new Promise((r) => setTimeout(r, 1000));
    expect(asked[0], JSON.stringify({ now: await st(), runs: await sql`select status, return_message from cron.job_run_details order by start_time desc limit 3` })).toEqual({ path: "/api/cron/world", method: "POST", auth: `Bearer ${KEY}` });
    expect(await st()).toMatchObject({ st: "ok", url, hit_at: expect.any(Date), miss: 0 });
    expect((await sql`select app.w_wake_setup(null) as r`)[0]!.r).toBe("nourl");
    expect(await jobs()).toEqual([]);
  }, 170_000);
});
