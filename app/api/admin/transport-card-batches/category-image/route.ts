import { NextResponse } from "next/server";
import { getAuthSession } from "@/lib/auth";
import { ensureDatabase, getPool } from "@/lib/db";

export const dynamic = "force-dynamic";
const maxImageBytes = 2 * 1024 * 1024;

async function requireAdmin() {
  const session = await getAuthSession();
  if (!session) return { response: NextResponse.json({ error: "Sign in required." }, { status: 401 }) } as const;
  if (session.role !== "admin") return { response: NextResponse.json({ error: "Admin access required." }, { status: 403 }) } as const;
  return {} as const;
}

function imageMime(bytes: Buffer) {
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return null;
}

function validCategoryId(value: string | null) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  const categoryId = validCategoryId(new URL(request.url).searchParams.get("categoryId"));
  if (!categoryId) return NextResponse.json({ error: "Choose a valid category." }, { status: 400 });
  try {
    await ensureDatabase();
    const rows = await getPool().query("SELECT image_data, image_mime FROM transport_production_category_images WHERE category_id = ? LIMIT 1", [categoryId]) as Array<{ image_data: Buffer; image_mime: string }>;
    const row = rows[0];
    if (!row || !["image/jpeg", "image/png", "image/webp"].includes(row.image_mime)) return new Response(null, { status: 404, headers: { "Cache-Control": "private, no-store" } });
    const body = new ArrayBuffer(row.image_data.byteLength);
    new Uint8Array(body).set(row.image_data);
    return new Response(body, { headers: { "Content-Type": row.image_mime, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  } catch (error) {
    console.error("Failed to load category image:", error);
    return NextResponse.json({ error: "The category image could not be loaded." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  try {
    const formData = await request.formData();
    const categoryId = validCategoryId(typeof formData.get("categoryId") === "string" ? String(formData.get("categoryId")) : null);
    const file = formData.get("image");
    if (!categoryId) return NextResponse.json({ error: "Choose a valid category." }, { status: 400 });
    if (!(file instanceof File) || file.size === 0 || file.size > maxImageBytes) return NextResponse.json({ error: "Choose an image no larger than 2 MB." }, { status: 400 });
    const bytes = Buffer.from(await file.arrayBuffer());
    const mime = imageMime(bytes);
    if (!mime) return NextResponse.json({ error: "Use a valid JPG, PNG, or WebP image." }, { status: 400 });
    await ensureDatabase();
    const pool = getPool();
    const categories = await pool.query("SELECT id FROM transport_production_categories WHERE id = ? LIMIT 1", [categoryId]) as Array<{ id: number }>;
    if (!categories[0]) return NextResponse.json({ error: "The category could not be found." }, { status: 404 });
    await pool.query(
      `INSERT INTO transport_production_category_images (category_id, image_data, image_mime)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE image_data = VALUES(image_data), image_mime = VALUES(image_mime)`,
      [categoryId, bytes, mime],
    );
    return NextResponse.json({ success: true, has_image: true }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Failed to save category image:", error);
    return NextResponse.json({ error: "The category image could not be saved. Please try again." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if ("response" in auth) return auth.response;
  const categoryId = validCategoryId(new URL(request.url).searchParams.get("categoryId"));
  if (!categoryId) return NextResponse.json({ error: "Choose a valid category." }, { status: 400 });
  try {
    await ensureDatabase();
    await getPool().query("DELETE FROM transport_production_category_images WHERE category_id = ?", [categoryId]);
    return NextResponse.json({ success: true, has_image: false }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Failed to remove category image:", error);
    return NextResponse.json({ error: "The category image could not be removed." }, { status: 503 });
  }
}
