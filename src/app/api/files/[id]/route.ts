import { and, eq, like, or } from "drizzle-orm";
import { db } from "@/db";
import { driverProfiles, files, shipments, vehicles } from "@/db/schema";
import { getRequestUser } from "@/server/auth";
import { OPEN_STATUSES, canServe } from "@/lib/domain";
import { getSettings, vehicleLimitsOf } from "@/server/settings";
import { signedPackageUrl } from "@/server/package-storage";
import { verifyFileSignature } from "@/lib/signed-urls";

export const dynamic = "force-dynamic";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Fotos de paquete: propietario, admin o repartidor aprobado compatible con el envío. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return new Response("No encontrado", { status: 404 });
  const user = await getRequestUser(req);
  const sp = new URL(req.url).searchParams;
  const signed = verifyFileSignature(id, sp.get("exp"), sp.get("sig"));
  if (!user && !signed) return new Response("No autorizado", { status: 401 });
  const [f] = await db.select().from(files).where(eq(files.id, id)).limit(1);
  if (!f) return new Response("No encontrado", { status: 404 });
  let allowed = false;
  if (f.purpose === "package") {
    if (user) {
      allowed = user.role === "admin" || f.ownerId === user.id;
      if (!allowed && user.isDriver && user.driverStatus === "approved") {
        const [vehicle] = await db.select().from(vehicles).where(eq(vehicles.driverId, user.id)).limit(1);
        const [profile] = await db.select().from(driverProfiles).where(eq(driverProfiles.userId, user.id)).limit(1);
        if (vehicle && profile) {
          const related = await db.select().from(shipments).where(and(like(shipments.packagePhotos, `%${id}%`), or(eq(shipments.driverId, user.id), eq(shipments.customerId, f.ownerId))));
          const limits = vehicleLimitsOf(await getSettings());
          allowed = related.some((s) => s.driverId === user.id || (profile.isAvailable && OPEN_STATUSES.includes(s.status) && canServe(vehicle.type, s, limits)));
        }
      }
    }
  } else {
    allowed = signed || Boolean(user && (user.role === "admin" || f.ownerId === user.id || f.purpose === "avatar"));
    if (!allowed && user && f.purpose === "delivery") {
      const [s] = await db.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.deliveryPhotoFileId, f.id), eq(shipments.customerId, user.id))).limit(1);
      allowed = !!s;
    }
  }
  if (!allowed) return new Response("Sin permiso", { status: 403 });
  if (f.storagePath) {
    try { return new Response(null, { status: 302, headers: { Location: await signedPackageUrl(f.storagePath), "Cache-Control": "private, no-store" } }); }
    catch (e) { console.error("[FleteYa] No se pudo abrir la foto privada:", e); return new Response("No pudimos abrir la foto. Intentá de nuevo.", { status: 502 }); }
  }
  return new Response(new Uint8Array(f.data) as unknown as BodyInit, { headers: { "Content-Type": f.mime, "Content-Length": String(f.size), "Content-Disposition": "inline", "Cache-Control": f.purpose === "package" ? "private, no-store" : "private, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
