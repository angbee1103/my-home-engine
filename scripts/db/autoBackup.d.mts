import type { Sql } from "postgres";

export type R2Target = { endpoint: string; bucket: string; creds: { accessKeyId: string; secretAccessKey: string; region: string; service: string } };
export type UpdateBackup = { id: string; key: string; made_at: string; bytes: number; sha: string; engine: string; r2: R2Target };

export declare function signRequest(
  creds: { accessKeyId: string; secretAccessKey: string; region: string; service: string },
  opt: { method: string; base: string; path: string; headers?: Record<string, string>; payloadHash: string; date: Date },
): { url: string; headers: Record<string, string> };
export declare function r2FromEnv(env: Record<string, string | undefined>): R2Target | null;
export declare function pendingIds(sql: Sql, all: { id: number }[]): Promise<number[]>;
export declare function installedHome(sql: Sql): Promise<boolean>;
export declare function takeUpdateBackup(sql: Sql, env: Record<string, string | undefined>, opt: { engine: string; fetchImpl?: typeof fetch; now?: Date }): Promise<UpdateBackup>;
export declare function recordUpdateBackup(sql: Sql, made: UpdateBackup, opt: { keep: number; fetchImpl?: typeof fetch }): Promise<number>;
