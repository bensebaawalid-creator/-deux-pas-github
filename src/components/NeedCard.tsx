// Carte d'un signalement dans la liste : une zone, ses besoins indépendants.
import { ChevronLeft, ChevronRight, MapPin, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { km } from "../lib/format.ts";
import type { ReportGroup } from "../lib/needs.ts";
import { CategoryLabel, ConfirmedAgo, StatusChip, TrustBadges } from "./NeedBits.tsx";

export function NeedCard({ group }: { group: ReportGroup }) {
  const { t, i18n } = useTranslation();
  return (
    <li className="animate-rise">
      <Link
        to={`/b/${group.report_id}`}
        className="block rounded-[var(--radius-card)] bg-white p-4 shadow-[var(--shadow-soft)] ring-1 ring-transparent transition hover:ring-sage focus-visible:ring-forest"
      >
        <div className="mb-3 flex items-center gap-2 text-sm text-muted">
          <MapPin aria-hidden className="size-4 text-forest" />
          <span className="font-semibold text-ink">{group.city_name ?? t("home.zoneOf")}</span>
          <span aria-hidden>·</span>
          <span>{t("need.distance", { km: km(group.distance_km, i18n.language) })}</span>
          <span className="ms-auto text-forest">
            <ChevronRight aria-hidden className="size-5 rtl:hidden" />
            <ChevronLeft aria-hidden className="hidden size-5 rtl:block" />
            <span className="sr-only">{t("need.openDetails")}</span>
          </span>
        </div>
        <ul className="space-y-2">
          {group.needs.map((n) => (
            <li key={n.need_id} className="flex items-center justify-between gap-3">
              <CategoryLabel code={n.category} className="text-[15px]" />
              <StatusChip status={n.status} />
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <ConfirmedAgo iso={group.last_confirmed_at} />
          {group.beneficiaries && (
            <span className="inline-flex items-center gap-1 text-sm text-muted">
              <Users aria-hidden className="size-3.5" />
              {t("need.people", { count: group.beneficiaries })}
            </span>
          )}
        </div>
        {(group.association_name || group.verified || group.needs_verification || group.is_demo || group.source === "beneficiary") && (
          <div className="mt-3">
            <TrustBadges {...group} />
          </div>
        )}
      </Link>
    </li>
  );
}
