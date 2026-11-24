import "server-only";
import { getPool } from "@/lib/db";

type Queryable = { query(sql: string, values?: unknown[]): Promise<unknown> };
export const defaultRequiredCheckpointCount = 3;
export const minRequiredCheckpointCount = 1;
export const maxRequiredCheckpointCount = 10;

export async function getRequiredCheckpointCount(queryable: Queryable = getPool()) {
  const rows = await queryable.query(
    "SELECT setting_value FROM transport_app_settings WHERE setting_key = 'required_checkpoint_count' LIMIT 1",
  ) as Array<{ setting_value: string | number }>;
  const count = Number(rows[0]?.setting_value ?? defaultRequiredCheckpointCount);
  return Number.isSafeInteger(count) && count >= minRequiredCheckpointCount && count <= maxRequiredCheckpointCount
    ? count
    : defaultRequiredCheckpointCount;
}
