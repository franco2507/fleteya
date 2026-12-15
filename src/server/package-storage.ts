import { randomUUID } from "node:crypto";

/** Supabase Storage privado; sin credenciales, el archivo se guarda en la tabla files existente. */
const url = () => process.env.SUPABASE_URL?.replace(/\/$/, "");
const key = () => process.env.SUPABASE_SERVICE_ROLE_KEY;
const bucket = () => process.env.SUPABASE_PACKAGE_BUCKET || "package-photos";
export const packageStorageConfigured = () => Boolean(url() && key());

async function storage(path: string, init: RequestInit) {
  const base = url();
  const secret = key();
  if (!base || !secret) throw new Error("Supabase Storage no está configurado.");
  const res = await fetch(`${base}/storage/v1${path}`, {
    ...init,
    headers: { apikey: secret, Authorization: `Bearer ${secret}`, ...init.headers },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Storage ${res.status}: ${await res.text().catch(() => "")}`);
  return res;
}

let bucketReady = false;
async function ensureBucket() {
  if (bucketReady) return;
  const base = url(), secret = key();
  if (!base || !secret) return;
  const check = await fetch(`${base}/storage/v1/bucket/${encodeURIComponent(bucket())}`, {
    headers: { apikey: secret, Authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(10_000),
  });
  if (check.status === 404) {
    await storage("/bucket", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: bucket(), name: bucket(), public: false, file_size_limit: 6 * 1024 * 1024, allowed_mime_types: ["image/jpeg", "image/png", "image/webp"] }) });
  } else if (!check.ok) {
    throw new Error("No pudimos verificar el bucket privado de fotografías.");
  } else {
    const data = await check.json();
    if (data.public) throw new Error("El bucket de fotografías debe ser privado.");
  }
  bucketReady = true;
}

export async function storePackagePhoto(ownerId: number, data: Buffer, mime: string): Promise<string> {
  await ensureBucket();
  const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
  const path = `packages/${ownerId}/${randomUUID()}.${ext}`;
  await storage(`/object/${encodeURIComponent(bucket())}/${path}`, { method: "POST", headers: { "Content-Type": mime, "x-upsert": "false" }, body: new Uint8Array(data) });
  return path;
}

/** El servidor firma después de verificar la sesión y la pertenencia del envío. */
export async function signedPackageUrl(path: string): Promise<string> {
  const res = await storage(`/object/sign/${encodeURIComponent(bucket())}/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 300 }) });
  const j = await res.json();
  if (!j.signedURL) throw new Error("Supabase no devolvió una URL firmada.");
  const signed = j.signedURL as string;
  return signed.startsWith("http") ? signed : `${url()}${signed.startsWith("/storage/v1") ? "" : "/storage/v1"}${signed}`;
}
