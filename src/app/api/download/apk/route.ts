import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-dynamic";
const file = () => join(process.cwd(), "public", "downloads", "fleteya-debug.apk");

async function headers() {
  const info = await stat(file());
  return {
    "Content-Type": "application/vnd.android.package-archive",
    "Content-Disposition": 'attachment; filename="FleteYa-debug.apk"',
    "Content-Length": String(info.size),
    "Cache-Control": "public, max-age=300",
    "X-Content-Type-Options": "nosniff",
  };
}

export async function HEAD() {
  try { return new Response(null, { headers: await headers() }); }
  catch { return new Response(null, { status: 404 }); }
}

export async function GET() {
  try {
    const h = await headers();
    return new Response(new Uint8Array(await readFile(file())) as unknown as BodyInit, { headers: h });
  } catch {
    return Response.json({ error: "El APK todavía no está generado. Ejecutá scripts/build-android.sh." }, { status: 404 });
  }
}
