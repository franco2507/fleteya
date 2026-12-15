"use client";

import "leaflet/dist/leaflet.css";
import { useEffect, useMemo, useRef, useState } from "react";
import type * as LeafletNS from "leaflet";
import { LocateFixed } from "lucide-react";
import { fetchRoute } from "@/lib/client-api";
import { watchDevicePosition } from "@/lib/device-location";
import type { LatLng, Zone } from "@/lib/geo";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  kind: "origin" | "dest" | "stop" | "driver" | "order" | "me";
  label?: string;
  title?: string;
  draggable?: boolean;
};

type Props = {
  markers: MapMarker[];
  zone: Zone;
  route?: [number, number][] | null;
  className?: string;
  onPick?: (p: LatLng) => void;
  onMarkerDrag?: (id: string, p: LatLng) => void;
  onMarkerClick?: (id: string) => void;
  /** Muestra la posición del propio dispositivo (pide permiso de ubicación). */
  showMe?: boolean;
  /** Vista fija: sin arrastre, zoom, controles ni selección de puntos. */
  readOnly?: boolean;
};

// Mosaicos de OpenStreetMap. Para alto volumen se puede usar otro proveedor con NEXT_PUBLIC_MAP_TILES_URL.
const TILES = process.env.NEXT_PUBLIC_MAP_TILES_URL || "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const esc = (s: string) => s.replace(/[&<>"']/g, "");
const ARROW = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2 4.5 20.3l7.5-3.6 7.5 3.6z"/></svg>';

function iconHtml(m: MapMarker) {
  if (m.kind === "me") return '<div class="fy-me"></div>';
  if (m.kind === "driver") return `<div class="fy-pin fy-pin-driver">${ARROW}</div>`;
  const fallback = m.kind === "origin" ? "A" : m.kind === "dest" ? "B" : "";
  return `<div class="fy-pin fy-pin-${m.kind}">${esc(m.label ?? fallback)}</div>`;
}

export default function MapView({ markers, zone, route, className = "h-64", onPick, onMarkerDrag, onMarkerClick, showMe, readOnly = false }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const leaflet = useRef<typeof LeafletNS | null>(null);
  const map = useRef<LeafletNS.Map | null>(null);
  const layers = useRef(new Map<string, { marker: LeafletNS.Marker; html: string }>());
  const line = useRef<LeafletNS.Polyline | null>(null);
  const zoom = useRef<LeafletNS.Control.Zoom | null>(null);
  const wasReadOnly = useRef(readOnly);
  const signature = useRef("");
  const cb = useRef({ onPick, onMarkerDrag, onMarkerClick, readOnly });
  const [ready, setReady] = useState(false);
  const [me, setMe] = useState<LatLng | null>(null);

  useEffect(() => {
    cb.current = { onPick, onMarkerDrag, onMarkerClick, readOnly };
  });

  // Crear el mapa una sola vez.
  useEffect(() => {
    let cancelled = false;
    let observer: ResizeObserver | null = null;
    const store = layers.current;
    (async () => {
      const mod = await import("leaflet");
      if (cancelled || !el.current || map.current) return;
      const L = ((mod as unknown as { default?: typeof LeafletNS }).default ?? mod) as typeof LeafletNS;
      leaflet.current = L;
      const bounds: LeafletNS.LatLngBoundsExpression = [
        [zone.minLat, zone.minLng],
        [zone.maxLat, zone.maxLng],
      ];
      // Sin animaciones: al cerrarse el mapa (por ejemplo al entregarse el envío) no queda ningún cuadro pendiente.
      const m = L.map(el.current, {
        zoomControl: false,
        ...(readOnly ? { dragging: false, touchZoom: false, scrollWheelZoom: false, doubleClickZoom: false, boxZoom: false, keyboard: false, tapHold: false } : { scrollWheelZoom: true }),
        zoomAnimation: false,
        fadeAnimation: false,
        markerZoomAnimation: false,
      }).fitBounds(bounds, { animate: false });
      L.tileLayer(TILES, { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(m);
      L.rectangle(bounds, { color: "#0E1728", weight: 1.5, dashArray: "6 7", fill: false, interactive: false, opacity: 0.55 }).addTo(m);
      m.on("click", (e: LeafletNS.LeafletMouseEvent) => {
        if (!cb.current.readOnly) cb.current.onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng });
      });
      map.current = m;
      observer = new ResizeObserver(() => m.invalidateSize());
      observer.observe(el.current);
      setReady(true);
    })();
    return () => {
      cancelled = true;
      observer?.disconnect();
      const current = map.current;
      if (current) {
        try {
          current.stop(); // corta paneos/zooms en curso: si no, un cuadro pendiente falla al desmontar
          current.off();
          current.remove();
        } catch {
          /* el mapa ya estaba cerrado */
        }
      }
      map.current = null;
      store.clear();
      line.current = null;
      zoom.current = null;
      signature.current = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Controles y gestos: solo el mapa publicado usa el modo de solo lectura.
  useEffect(() => {
    const m = map.current;
    const L = leaflet.current;
    if (!ready || !m || !L) return;
    const handlers = [m.dragging, m.touchZoom, m.scrollWheelZoom, m.doubleClickZoom, m.boxZoom, m.keyboard, m.tapHold];
    if (readOnly) {
      for (const handler of handlers) handler?.disable();
    } else if (wasReadOnly.current) {
      m.dragging?.enable();
      m.scrollWheelZoom?.enable();
      m.doubleClickZoom?.enable();
      m.boxZoom?.enable();
      m.keyboard?.enable();
      if (L.Browser.touch) m.touchZoom?.enable();
      if (L.Browser.touch && L.Browser.safari && L.Browser.mobile) m.tapHold?.enable();
    }
    wasReadOnly.current = readOnly;
    if (readOnly) {
      zoom.current?.remove();
      zoom.current = null;
    } else if (!zoom.current) {
      zoom.current = L.control.zoom({ position: "topright" }).addTo(m);
    }
  }, [ready, readOnly]);

  // Posición propia (opcional).
  useEffect(() => {
    if (!showMe) return;
    return watchDevicePosition(
      (p) => setMe({ lat: p.lat, lng: p.lng }),
      (e) => {
        if (e !== "unavailable") setMe(null);
      },
    );
  }, [showMe]);

  // Sincronizar marcadores.
  useEffect(() => {
    const L = leaflet.current;
    const m = map.current;
    if (!ready || !L || !m) return;
    try {
    const all: MapMarker[] = me && showMe ? [...markers, { id: "__me", kind: "me", lat: me.lat, lng: me.lng, title: "Tu ubicación" }] : markers;
    const seen = new Set<string>();
    for (const mk of all) {
      seen.add(mk.id);
      const html = iconHtml(mk);
      const icon = () => L.divIcon({ html, className: "fy-marker", iconSize: [36, 36], iconAnchor: [18, 18] });
      const cur = layers.current.get(mk.id);
      if (!cur) {
        const marker = L.marker([mk.lat, mk.lng], {
          icon: icon(),
          draggable: !readOnly && Boolean(mk.draggable),
          keyboard: !readOnly,
          title: mk.title,
          zIndexOffset: mk.kind === "driver" ? 1000 : mk.kind === "me" ? 500 : 0,
          interactive: !readOnly && mk.kind !== "me",
        }).addTo(m);
        if (mk.title && !readOnly) {
          marker.bindTooltip(mk.title, { direction: "top", offset: [0, -18] });
        }
        marker.on("dragend", () => {
          const p = marker.getLatLng();
          if (!cb.current.readOnly) cb.current.onMarkerDrag?.(mk.id, { lat: p.lat, lng: p.lng });
        });
        marker.on("click", () => { if (!cb.current.readOnly) cb.current.onMarkerClick?.(mk.id); });
        layers.current.set(mk.id, { marker, html });
      } else {
        cur.marker.setLatLng([mk.lat, mk.lng]);
        if (mk.title && !readOnly && cur.marker.getTooltip()) {
          cur.marker.setTooltipContent(mk.title);
        }
        if (cur.html !== html) {
          cur.marker.setIcon(icon());
          cur.html = html;
        }
      }
    }
    for (const [id, layer] of layers.current) {
      if (!seen.has(id)) {
        layer.marker.remove();
        layers.current.delete(id);
      }
    }
    // Reencuadrar cuando cambia el conjunto o posición de puntos
    const sig = markers.map((x) => `${x.id}:${x.lat.toFixed(4)},${x.lng.toFixed(4)}`).join("|");
    if (sig !== signature.current) {
      signature.current = sig;
      const pts = markers.map((x) => [x.lat, x.lng] as [number, number]);
      if (pts.length === 1) {
        m.setView(pts[0], Math.max(m.getZoom(), 15), { animate: false });
      } else if (pts.length > 1 && (!route || route.length <= 1)) {
        m.fitBounds(pts, { padding: [44, 44], maxZoom: 16, animate: false });
      } else if (pts.length === 0) {
        m.fitBounds(
          [
            [zone.minLat, zone.minLng],
            [zone.maxLat, zone.maxLng],
          ],
          { animate: false }
        );
      }
    }
    } catch {
      /* el mapa se estaba desmontando */
    }
  }, [ready, markers, me, showMe, route, zone, readOnly]);

  // Dibujar el recorrido por las calles y ajustar el zoom para mostrar ambos puntos y la ruta completa
  useEffect(() => {
    const L = leaflet.current;
    const m = map.current;
    if (!ready || !L || !m) return;
    try {
      line.current?.remove();
      line.current = null;
      if (route && route.length > 1) {
        line.current = L.polyline(route, { color: "#0E1728", weight: 5, opacity: 0.85, lineCap: "round", lineJoin: "round", interactive: !readOnly, smoothFactor: readOnly ? 0 : 1 }).addTo(m);
        // Ajustar el zoom para mostrar todo el recorrido y ambos puntos
        m.fitBounds(line.current.getBounds(), { padding: [44, 44], maxZoom: 16, animate: false });
      }
    } catch {
      /* el mapa se estaba desmontando */
    }
  }, [ready, route, readOnly]);

  const centerMap = () => {
    const m = map.current;
    if (!m) return;
    try {
      if (line.current && route && route.length > 1) {
        m.fitBounds(line.current.getBounds(), { padding: [44, 44], maxZoom: 16, animate: false });
      } else if (markers.length > 1) {
        const pts = markers.map((x) => [x.lat, x.lng] as [number, number]);
        m.fitBounds(pts, { padding: [44, 44], maxZoom: 16, animate: false });
      } else if (markers.length === 1) {
        m.setView([markers[0].lat, markers[0].lng], 15, { animate: false });
      } else {
        m.fitBounds(
          [
            [zone.minLat, zone.minLng],
            [zone.maxLat, zone.maxLng],
          ],
          { animate: false }
        );
      }
    } catch {}
  };

  return (
    <div className={`fy-map relative overflow-hidden rounded-3xl ${readOnly ? "fy-map-readonly" : ""} ${className}`} data-readonly={readOnly ? "true" : undefined}>
      <div ref={el} className="h-full w-full" role={readOnly ? "img" : "application"} aria-label={readOnly ? "Recorrido del envío (vista fija)" : "Mapa"} />
      {ready && !readOnly ? (
        <button
          type="button"
          onClick={centerMap}
          title="Centrar mapa en los puntos del recorrido"
          aria-label="Centrar mapa en los puntos del recorrido"
          className="absolute bottom-3 right-3 z-[400] flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-navy shadow-[0_2px_10px_rgba(14,23,40,0.18)] border border-navy/10 transition hover:bg-cream active:scale-95"
        >
          <LocateFixed size={14} className="text-navy" />
          <span>Centrar mapa</span>
        </button>
      ) : !ready ? (
        <div className="absolute inset-0 grid place-items-center text-sm text-navy/50">Cargando mapa…</div>
      ) : null}
    </div>
  );
}

type Pt = { lat: number; lng: number };

/** Mapa de un envío: retiro, paradas, entrega, recorrido por calles y (si existe) la posición real del repartidor. */
export function TripMap({
  zone,
  origin,
  dest,
  stops = [],
  driver,
  showMe,
  className,
  readOnly = false,
}: {
  zone: Zone;
  origin: Pt;
  dest: Pt;
  stops?: Pt[];
  driver?: Pt | null;
  showMe?: boolean;
  className?: string;
  readOnly?: boolean;
}) {
  const [route, setRoute] = useState<[number, number][] | null>(null);
  const [routeState, setRouteState] = useState<"loading" | "ready" | "error">("loading");
  const key = [origin, ...stops, dest].map((p) => `${p.lat},${p.lng}`).join(";");

  useEffect(() => {
    let off = false;
    const pts = key.split(";").map((s) => {
      const [lat, lng] = s.split(",").map(Number);
      return { lat, lng };
    });
    let retry: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    const load = () => {
      fetchRoute(pts)
        .then((r) => {
          if (off) return;
          if (readOnly && (r.source !== "osrm" || r.geometry.length < 2)) {
            if (attempts++ === 0) { retry = setTimeout(load, 2000); return; }
            setRoute(null);
            setRouteState("error");
            return;
          }
          setRoute(r.geometry);
          if (readOnly) setRouteState("ready");
        })
        .catch(() => { if (!off && readOnly) setRouteState("error"); });
    };
    if (readOnly) setRouteState("loading");
    load();
    return () => {
      off = true;
      clearTimeout(retry);
    };
  }, [key, readOnly]);

  const markers = useMemo<MapMarker[]>(() => {
    const pts = key.split(";").map((s) => s.split(",").map(Number));
    const list: MapMarker[] = pts.map(([lat, lng], i) =>
      i === 0
        ? { id: "origin", kind: "origin", lat, lng, title: "Punto A · Retiro" }
        : i === pts.length - 1
          ? { id: "dest", kind: "dest", lat, lng, title: "Punto B · Entrega" }
          : { id: `stop-${i}`, kind: "stop", lat, lng, label: String(i), title: `Parada ${i}` },
    );
    if (driver) list.push({ id: "driver", kind: "driver", lat: driver.lat, lng: driver.lng, title: "Repartidor" });
    return list;
  }, [key, driver?.lat, driver?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <MapView zone={zone} markers={markers} route={route} showMe={showMe} className={className} readOnly={readOnly} />
      {readOnly && routeState === "loading" ? <p className="mt-2 text-xs text-navy/55" role="status">Cargando recorrido por calles…</p> : null}
      {readOnly && routeState === "error" ? <p className="mt-2 text-xs text-navy/60" role="status">No pudimos cargar el recorrido por calles. Se muestran los puntos del envío.</p> : null}
    </>
  );
}
