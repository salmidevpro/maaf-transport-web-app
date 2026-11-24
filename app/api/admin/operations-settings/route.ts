import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth";
import { ensureDatabase, getPool } from "@/lib/db";
import { defaultRequiredCheckpointCount, maxRequiredCheckpointCount, minRequiredCheckpointCount } from "@/lib/checkpoint-settings";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const session = await getAuthSession();
  if (!session) return { response: NextResponse.json({ error: "Sign in required." }, { status: 401 }) } as const;
  if (session.role !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) } as const;
  return {} as const;
}

export async function GET() {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  try {
    await ensureDatabase();
    const rows = await getPool().query("SELECT setting_value FROM transport_app_settings WHERE setting_key = 'required_checkpoint_count' LIMIT 1") as Array<{ setting_value: string | number }>;
    const value = Number(rows[0]?.setting_value ?? defaultRequiredCheckpointCount);
    const requiredCheckpoints = Number.isSafeInteger(value) && value >= minRequiredCheckpointCount && value <= maxRequiredCheckpointCount ? value : defaultRequiredCheckpointCount;
    return NextResponse.json({ requiredCheckpoints }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Failed to load checkpoint settings:", error);
    return NextResponse.json({ error: "Checkpoint settings could not be loaded." }, { status: 503 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  let body: { requiredCheckpoints?: unknown };
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Choose a valid checkpoint count." }, { status: 400 }); }
  const requiredCheckpoints = Number(body.requiredCheckpoints);
  if (!Number.isSafeInteger(requiredCheckpoints) || requiredCheckpoints < minRequiredCheckpointCount || requiredCheckpoints > maxRequiredCheckpointCount) {
    return NextResponse.json({ error: `Choose between ${minRequiredCheckpointCount} and ${maxRequiredCheckpointCount} checkpoints.` }, { status: 400 });
  }
  try {
    await ensureDatabase();
    const connection = await getPool().getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        "INSERT INTO transport_app_settings (setting_key, setting_value) VALUES ('required_checkpoint_count', ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)",
        [String(requiredCheckpoints)],
      );
      let newlyCompleted = 0;
      for (const table of ["transport_production_trip_assignments", "transport_card_trip_assignments", "transport_card_trips"]) {
        const result = await connection.query(
          `UPDATE ${table} SET status = 'completed', current_step = ?, completed_at = COALESCE(completed_at, UTC_TIMESTAMP())
           WHERE status IN ('ready','in_transit') AND current_step > ?`,
          [requiredCheckpoints + 1, requiredCheckpoints],
        ) as { affectedRows?: number };
        newlyCompleted += Number(result.affectedRows ?? 0);
      }
      await connection.commit();
      return NextResponse.json({ requiredCheckpoints, newlyCompleted }, { headers: { "Cache-Control": "private, no-store" } });
    } catch (error) { await connection.rollback(); throw error; }
    finally { connection.release(); }
  } catch (error) {
    console.error("Failed to save checkpoint settings:", error);
    return NextResponse.json({ error: "Checkpoint settings could not be saved." }, { status: 503 });
  }
}
