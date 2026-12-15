import { NextResponse } from "next/server";
import { db } from "@/db";
import { files } from "@/db/schema";
import type { FilePurpose } from "@/lib/domain";
import { getSessionUser, urlSessionsEnabled, userFromUrlToken, verifyCsrfToken } from "@/server/auth";
import { packageStorageConfigured, storePackagePhoto } from "@/server/package-storage";

export const dynamic = "force-dynamic";

const MAX_BYTES = 6 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const PURPOSES: FilePurpose[] = ["avatar", "document", "delivery", "package"];
const fail = (error: string, status: number, code?: string) => NextResponse.json({ ok: false, error, ...(code ? { code } : {}) }, { status });

/** Sube archivos autenticados. Las fotos del paquete usan Supabase Storage privado cuando está configurado. */
export async function POST(req: Request) {
  let form: FormData;
  try { form = await req.formData(); } catch { return fail("No pudimos leer el archivo.", 400); }
  let user;
  if (form.get("mode") === "token" && urlSessionsEnabled()) {
    user = await userFromUrlToken(form.get("session"));
  } else {
    if (!(await verifyCsrfToken(form.get("csrf")))) return fail("No pudimos verificar tu navegador. Recargá la página e intentá de nuevo.", 403, "csrf");
    user = await getSessionUser();
  }
  if (!user) return fail("Tu sesión venció. Volvé a ingresar.", 401);
  const purpose = String(form.get("purpose") ?? "") as FilePurpose;
  const file = form.get("file");
  if (!PURPOSES.includes(purpose) || !(file instanceof Blob)) return fail("Archivo inválido.", 400);
  if (purpose === "package" && !user.isCustomer) return fail("Solo el cliente puede subir fotos de su paquete.", 403);
  const allowed = purpose === "document" ? [...IMAGE_TYPES, "application/pdf"] : IMAGE_TYPES;
  if (!allowed.includes(file.type)) return fail(purpose === "document" ? "Subí una imagen (JPG, PNG, WEBP) o un PDF." : "Subí una imagen JPG, PNG o WEBP.", 400);
  if (file.size === 0 || file.size > MAX_BYTES) return fail("El archivo debe pesar menos de 6 MB.", 400);
  const data = Buffer.from(await file.arrayBuffer());
  let storagePath: string | null = null;
  if (purpose === "package" && packageStorageConfigured()) {
    try { storagePath = await storePackagePhoto(user.id, data, file.type); }
    catch (e) { console.error("[FleteYa] No se pudo guardar la foto del paquete:", e); return fail("No pudimos guardar la foto en el almacenamiento privado. Intentá de nuevo.", 502); }
  }
  const [row] = await db.insert(files).values({ ownerId: user.id, purpose, mime: file.type, size: data.length, data: storagePath ? Buffer.alloc(0) : data, storagePath }).returning({ id: files.id });
  return NextResponse.json({ ok: true, data: { id: row.id } });
}
