import type { Sql } from "postgres";

export class MigrateError extends Error {
  code: string;
  constructor(code: string, text: string);
}
export type Migration = { id: number; name: string; file: string; text: string; checksum: string };
export function listMigrations(dir: string): Migration[];
export function applyMigrations(
  sql: Sql,
  opt: { dir: string; engine: string; log?: (line: string) => void },
): Promise<{ applied: number[]; already: number[]; latest: number }>;
export type UrlKind = "pooler_tx" | "pooler_session" | "direct" | "local" | "other" | "none";
export function diagnoseUrl(raw: string | undefined): { ok: boolean; kind: UrlKind; notes: string[] };
export function explainConnectError(err: unknown): string;
