import type { Sql, TransactionSql } from "postgres";

export type SnapshotRow = Record<string, unknown>;
export type SnapshotData = Record<string, unknown> & {
  home: Record<string, unknown>;
  authors: { id: string; login_id: string; nickname: string }[];
};
export type SnapshotCounts = { boards: number; posts: number; photos: number; themes: number; members: number };

export declare const SNAPSHOT_TABLES: readonly string[];
export declare const SNAPSHOT_HOME_DECOR: readonly string[];
export declare const SNAPSHOT_FILE_STATES: readonly string[];
export declare function canonical(data: Record<string, unknown>): string;
export declare function takeSnapshot(sql: Sql | TransactionSql): Promise<{ data: SnapshotData; counts: SnapshotCounts; home_id: string }>;
