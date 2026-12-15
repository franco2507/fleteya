import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const globalSecret = globalThis as typeof globalThis & { __fyFileSecret?: string };
const SECRET = process.env.FILE_SIGNING_SECRET || (globalSecret.__fyFileSecret ??= randomBytes(32).toString("hex"));

/** Genera una URL firmada con vencimiento temporal para acceder a un archivo protegido. */
export function signFileUrl(fileId: string, expiresInSec = 86400): string {
  const exp = Math.floor(Date.now() / 1000) + expiresInSec;
  const sig = createHmac("sha256", SECRET).update(`${fileId}:${exp}`).digest("hex");
  return `/api/files/${fileId}?exp=${exp}&sig=${sig}`;
}

/** Verifica si la firma y la fecha de expiración de una URL firmada son válidas. */
export function verifyFileSignature(fileId: string, expStr: string | null, sig: string | null): boolean {
  if (!expStr || !sig) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Math.floor(Date.now() / 1000) > exp) return false;
  const expected = createHmac("sha256", SECRET).update(`${fileId}:${exp}`).digest("hex");
  try {
    const a = Buffer.from(expected);
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  } catch {
    return false;
  }
}
