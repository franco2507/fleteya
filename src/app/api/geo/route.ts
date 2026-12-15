import { NextResponse } from "next/server";
import { validCoord, type LatLng } from "@/lib/geo";
import { getRequestUser } from "@/server/auth";
import { getRoute, reversePlace, searchPlaces } from "@/server/geo";
import { getSettings, zoneOf } from "@/server/settings";

export const dynamic = "force-dynamic";

const ok = (data: unknown) => NextResponse.json({ ok: true, data });
const fail = (error: string, status: number) => NextResponse.json({ ok: false, error }, { status });

/** Proxy de búsqueda de direcciones, geocodificación inversa y rutas (con caché y límite de consultas). */
export async function GET(req: Request) {
  const user = await getRequestUser(req);
  if (!user) return fail("No autorizado.", 401);
  const sp = new URL(req.url).searchParams;
  const op = sp.get("op");
  try {
    if (op === "search") {
      const q = (sp.get("q") ?? "").trim();
      if (q.length < 3) return ok([]);
      const zone = zoneOf(await getSettings());
      return ok(await searchPlaces(q, zone, sp.get("full") === "1"));
    }
    if (op === "reverse") {
      const p = { lat: Number(sp.get("lat")), lng: Number(sp.get("lng")) };
      if (!validCoord(p)) return fail("Coordenadas inválidas.", 400);
      return ok({ label: await reversePlace(p) });
    }
    if (op === "route") {
      const pts: LatLng[] = (sp.get("pts") ?? "")
        .split(";")
        .map((s) => s.split(",").map(Number))
        .map(([lat, lng]) => ({ lat, lng }));
      if (pts.length < 2 || pts.length > 8 || !pts.every(validCoord)) return fail("Recorrido inválido.", 400);
      return ok(await getRoute(pts));
    }
    return fail("Operación desconocida.", 400);
  } catch {
    return fail("El servicio de mapas no respondió.", 502);
  }
}
