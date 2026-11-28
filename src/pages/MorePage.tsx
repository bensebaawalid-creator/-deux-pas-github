import { BarChart3, Building2, ChevronLeft, ChevronRight, FileText, Phone, Settings, ShieldCheck, Undo2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Logo } from "../components/Logo.tsx";
import { Page, PageHeader } from "../components/ui.tsx";

export default function MorePage() {
  const { t } = useTranslation();
  const links = [
    { to: "/urgences", icon: Phone, label: t("nav.emergency") },
    { to: "/statistiques", icon: BarChart3, label: t("nav.stats") },
    { to: "/parametres", icon: Settings, label: t("nav.settings") },
    { to: "/association", icon: Building2, label: t("nav.association") },
    { to: "/retrait", icon: Undo2, label: t("nav.removal") },
    { to: "/confidentialite", icon: ShieldCheck, label: t("nav.privacy") },
    { to: "/mentions-legales", icon: FileText, label: t("nav.legal") },
  ];
  return (
    <>
      <PageHeader title={t("nav.more")} back={false} />
      <Page className="space-y-5">
        <div className="py-2"><Logo showSlogan /></div>
        <ul className="overflow-hidden rounded-[var(--radius-card)] bg-white shadow-[var(--shadow-soft)]">
          {links.map((l) => (
            <li key={l.to} className="border-b border-line last:border-0">
              <Link to={l.to} className="flex min-h-14 items-center gap-3 px-4 font-semibold hover:bg-paper">
                <l.icon aria-hidden className="size-5 text-forest" />
                <span className="flex-1">{l.label}</span>
                <ChevronRight aria-hidden className="size-5 text-muted rtl:hidden" />
                <ChevronLeft aria-hidden className="hidden size-5 text-muted rtl:block" />
              </Link>
            </li>
          ))}
        </ul>
      </Page>
    </>
  );
}
