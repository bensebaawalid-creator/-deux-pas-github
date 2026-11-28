// Petits éléments d'affichage des besoins : statut, catégorie, badges.
import { BadgeCheck, Clock, FlaskConical, ShieldQuestion } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CategoryCode, NeedStatus } from "../../supabase/functions/_shared/domain.ts";
import { CATEGORY_ICON } from "../lib/categories.ts";
import { relativeTime } from "../lib/format.ts";

const STATUS_STYLE: Record<NeedStatus, string> = {
  active: "bg-forest text-white",
  planned: "bg-amber text-ink",
  delivered: "bg-sage-light text-forest-dark ring-1 ring-inset ring-sage",
  expired: "bg-gray-100 text-muted",
};

export function StatusChip({ status }: { status: NeedStatus }) {
  const { t } = useTranslation();
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      {t(`status.${status}`)}
    </span>
  );
}

export function CategoryLabel({ code, className = "" }: { code: CategoryCode; className?: string }) {
  const { t } = useTranslation();
  const Icon = CATEGORY_ICON[code];
  return (
    <span className={`inline-flex items-center gap-2 font-semibold ${className}`}>
      <span aria-hidden className="inline-grid size-8 shrink-0 place-items-center rounded-xl bg-sage-light text-forest">
        <Icon className="size-4" />
      </span>
      {t(`categories.${code}`)}
    </span>
  );
}

export function ConfirmedAgo({ iso }: { iso: string }) {
  const { t, i18n } = useTranslation();
  return (
    <span className="inline-flex items-center gap-1 text-sm text-muted">
      <Clock aria-hidden className="size-3.5" />
      <time dateTime={iso}>{t("need.lastConfirmed", { when: relativeTime(iso, i18n.language) })}</time>
    </span>
  );
}

export function TrustBadges(props: {
  association_name: string | null;
  verified: boolean;
  needs_verification: boolean;
  source: string;
  is_demo: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-1.5">
      {props.is_demo && (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-light px-2.5 py-1 text-xs font-semibold text-ink ring-1 ring-inset ring-amber">
          <FlaskConical aria-hidden className="size-3.5" /> {t("need.demo")}
        </span>
      )}
      {props.association_name && (
        <span className="inline-flex items-center gap-1 rounded-full bg-sage-light px-2.5 py-1 text-xs font-semibold text-forest-dark">
          <BadgeCheck aria-hidden className="size-3.5" /> {t("need.byAssociation", { name: props.association_name })}
        </span>
      )}
      {props.verified && !props.association_name && (
        <span className="inline-flex items-center gap-1 rounded-full bg-sage-light px-2.5 py-1 text-xs font-semibold text-forest-dark">
          <BadgeCheck aria-hidden className="size-3.5" /> {t("need.verified")}
        </span>
      )}
      {props.needs_verification && (
        <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-muted ring-1 ring-inset ring-line">
          <ShieldQuestion aria-hidden className="size-3.5" /> {t("need.unverified")}
        </span>
      )}
      {props.source === "beneficiary" && (
        <span className="inline-flex items-center rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-muted ring-1 ring-inset ring-line">
          {t("need.selfReport")}
        </span>
      )}
    </div>
  );
}
