// Carte interactive (Leaflet + tuiles OpenStreetMap configurables).
// N'affiche que des zones approximatives (centre de maille + cercle d'imprécision).
import { L } from "./leaflet.ts";
import "leaflet.markercluster";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { CategoryCode } from "../../../supabase/functions/_shared/domain.ts";
import { categorySvg } from "../../lib/categories.ts";
import { config } from "../../lib/config.ts";
import type { ReportGroup } from "../../lib/needs.ts";
import { motionReduced } from "../../state/AppState.tsx";

export interface MapViewProps {
  center: { lat: number; lng: number } | null;
  zoom?: number;
  radiusKm?: number;
  groups?: ReportGroup[];
  selectedId?: string | null;
  onSelect?: (reportId: string) => void;
  onMoved?: (c: { lat: number; lng: number }) => void;
  /** Mode sélection de zone (formulaire de signalement). */
  pick?: { point: { lat: number; lng: number } | null; precisionM: number; onPick: (p: { lat: number; lng: number }) => void };
  className?: string;
  label: string;
}

function zoomForRadius(km: number) {
  if (km <= 1) return 15;
  if (km <= 2) return 14;
  if (km <= 5) return 13;
  if (km <= 10) return 12;
  if (km <= 20) return 11;
  return 9;
}

export function MapView({ center, zoom, radiusKm, groups = [], selectedId, onSelect, onMoved, pick, className = "", label }: MapViewProps) {
  const { t } = useTranslation();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const cluster = useRef<L.MarkerClusterGroup | null>(null);
  const zones = useRef<L.LayerGroup | null>(null);
  const searchCircle = useRef<L.Circle | null>(null);
  const pickLayer = useRef<L.LayerGroup | null>(null);
  const programmatic = useRef(false);
  const handlers = useRef({ onSelect, onMoved, onPick: pick?.onPick });
  handlers.current = { onSelect, onMoved, onPick: pick?.onPick };

  // Création unique de la carte
  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, {
      center: [46.6, 2.4],
      zoom: 6,
      minZoom: 4,
      maxZoom: Math.min(config.tileMaxZoom, 18),
      zoomControl: true,
      attributionControl: true,
      keyboard: true,
      zoomAnimation: !motionReduced(),
      fadeAnimation: !motionReduced(),
      markerZoomAnimation: !motionReduced(),
    });
    m.attributionControl.setPrefix(false);
    L.tileLayer(config.tileUrl, {
      attribution: config.tileAttribution,
      maxZoom: config.tileMaxZoom,
      subdomains: "abc",
      crossOrigin: false,
    }).addTo(m);
    zones.current = L.layerGroup().addTo(m);
    pickLayer.current = L.layerGroup().addTo(m);
    cluster.current = L.markerClusterGroup({
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      maxClusterRadius: 48,
      animate: !motionReduced(),
      iconCreateFunction: (c) =>
        L.divIcon({ html: `<div class="adp-cluster">${c.getChildCount()}</div>`, className: "", iconSize: [40, 40] }),
    }).addTo(m);
    m.on("click", (e: L.LeafletMouseEvent) => handlers.current.onPick?.({ lat: e.latlng.lat, lng: e.latlng.lng }));
    m.on("moveend", () => {
      if (programmatic.current) {
        programmatic.current = false;
        return;
      }
      const c = m.getCenter();
      handlers.current.onMoved?.({ lat: c.lat, lng: c.lng });
    });
    map.current = m;
    // La carte peut être montée dans un conteneur redimensionné après coup.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  // Centre et rayon de recherche
  useEffect(() => {
    const m = map.current;
    if (!m || !center) return;
    programmatic.current = true;
    m.setView([center.lat, center.lng], zoom ?? (radiusKm ? zoomForRadius(radiusKm) : 14), { animate: !motionReduced() });
    searchCircle.current?.remove();
    if (radiusKm) {
      searchCircle.current = L.circle([center.lat, center.lng], {
        radius: radiusKm * 1000,
        color: "#28634F",
        weight: 1.5,
        dashArray: "6 6",
        fill: false,
        interactive: false,
      }).addTo(m);
    }
  }, [center?.lat, center?.lng, radiusKm, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Marqueurs et zones approximatives
  useEffect(() => {
    const c = cluster.current;
    const z = zones.current;
    if (!c || !z) return;
    c.clearLayers();
    z.clearLayers();
    for (const g of groups) {
      const cats = [...new Set(g.needs.map((n) => n.category))] as CategoryCode[];
      const icons = cats.slice(0, 3).map((code) => categorySvg(code, 15)).join("");
      const more = cats.length > 3 ? `<span>+${cats.length - 3}</span>` : "";
      const cls = `adp-marker is-${g.status}${g.is_demo ? " is-demo" : ""}${g.report_id === selectedId ? " is-selected" : ""}`;
      const title = [
        cats.map((code) => t(`categories.${code}`)).join(", "),
        t(`status.${g.status}`),
        g.city_name ?? "",
      ].filter(Boolean).join(" — ");
      const marker = L.marker([g.cell_lat, g.cell_lng], {
        icon: L.divIcon({ html: `<div class="${cls}">${icons}${more}</div>`, className: "", iconSize: undefined, iconAnchor: [20, 14] }),
        title,
        alt: title,
        keyboard: true,
        riseOnHover: true,
      });
      marker.on("click", () => handlers.current.onSelect?.(g.report_id));
      marker.on("keypress", (e: L.LeafletKeyboardEvent) => {
        if (e.originalEvent.key === "Enter" || e.originalEvent.key === " ") handlers.current.onSelect?.(g.report_id);
      });
      c.addLayer(marker);
      // Rayon couvrant toute la maille (demi-diagonale), jamais un point précis.
      L.circle([g.cell_lat, g.cell_lng], {
        radius: g.precision_m * 0.71,
        color: "#28634F",
        weight: 1,
        opacity: 0.5,
        fillColor: "#B8D5C0",
        fillOpacity: 0.25,
        interactive: false,
      }).addTo(z);
    }
  }, [groups, selectedId, t]);

  // Mode sélection de zone
  useEffect(() => {
    const layer = pickLayer.current;
    const m = map.current;
    if (!layer || !m) return;
    layer.clearLayers();
    if (pick?.point) {
      L.circle([pick.point.lat, pick.point.lng], {
        radius: pick.precisionM * 0.71,
        color: "#28634F",
        weight: 2,
        fillColor: "#E8AD66",
        fillOpacity: 0.25,
        interactive: false,
      }).addTo(layer);
    }
  }, [pick?.point?.lat, pick?.point?.lng, pick?.precisionM]); // eslint-disable-line react-hooks/exhaustive-deps

  // Leaflet ajoute ses propres classes à son conteneur : on lui réserve un élément
  // dont React ne modifie jamais les attributs, sinon ces classes seraient écrasées.
  return (
    <div role="region" aria-label={label} className={`isolate ${className}`}>
      <div ref={el} className="h-full w-full" />
    </div>
  );
}
