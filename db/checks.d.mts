import type { Sql, TransactionSql } from "postgres";

export type ProblemCode =
  | "rls_off"
  | "schema_open"
  | "table_read_open"
  | "table_write_open"
  | "function_open"
  | "definer_path"
  | "policy_write"
  | "policy_role"
  | "inner_role_missing"
  | "inner_role_power"
  | "inner_role_member"
  | "inner_write_open"
  | "inner_read_open"
  | "inner_read_missing"
  | "inner_function_open"
  | "inner_function_missing";
export type Problem = { code: ProblemCode; what: string; text: string };
export type CheckReport = {
  ok: boolean;
  problems: Problem[];
  counts: { tables: number; rls_off: number; functions: number; policies: number; inner_tables: number };
};
/** db/exposed.json — 바깥 열쇠에 여는 것(V1은 빈 목록) + 안쪽 읽기 역할이 읽는 표 · 부르는 함수 */
export type Exposed = { tables_select?: string[]; functions?: string[]; inner_role?: string; inner_select?: string[]; inner_functions?: string[] };

export const OUR_SCHEMAS: string[];
export const OUTSIDE_ROLES: string[];
export function runChecks(sql: Sql | TransactionSql, exposed?: Exposed): Promise<CheckReport>;
