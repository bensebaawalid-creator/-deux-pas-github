// Icônes Lucide par catégorie (React pour l'interface, SVG brut pour les marqueurs).
import {
  BedDouble, Footprints, GlassWater, Package, Shirt, SprayCan, Utensils, type LucideIcon,
} from "lucide-react";
import {
  BedDouble as BedNode, Footprints as FootNode, GlassWater as GlassNode, Package as PackNode,
  Shirt as ShirtNode, SprayCan as SprayNode, Utensils as UtensilsNode, type IconNode,
} from "lucide";
import { CATEGORY_CODES, type CategoryCode } from "../../supabase/functions/_shared/domain.ts";

export { CATEGORY_CODES };

export const CATEGORY_ICON: Record<CategoryCode, LucideIcon> = {
  meal: Utensils,
  water: GlassWater,
  clothes: Shirt,
  shoes: Footprints,
  blankets: BedDouble,
  hygiene: SprayCan,
  other: Package,
};

const NODES: Record<CategoryCode, IconNode> = {
  meal: UtensilsNode,
  water: GlassNode,
  clothes: ShirtNode,
  shoes: FootNode,
  blankets: BedNode,
  hygiene: SprayNode,
  other: PackNode,
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** SVG statique (chaîne) d'une icône, pour les marqueurs Leaflet. */
export function categorySvg(code: CategoryCode, size = 16): string {
  const node = NODES[code] ?? PackNode;
  const children = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .map(([k, v]) => `${esc(k)}="${esc(String(v))}"`)
        .join(" ");
      return `<${esc(tag)} ${a}/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${children}</svg>`;
}
