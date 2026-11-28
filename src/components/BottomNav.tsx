// Navigation principale mobile : carte, signalement (bouton central), actions, plus.
import { HandHeart, Map, Menu, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NavLink } from "react-router-dom";

export function BottomNav() {
  const { t } = useTranslation();
  const item = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-xs font-semibold ${
      isActive ? "text-forest" : "text-muted hover:text-forest"
    }`;
  return (
    <nav
      aria-label={t("nav.mainNav")}
      className="fixed inset-x-0 bottom-0 z-[1100] border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
    >
      <div className="mx-auto flex max-w-lg items-stretch gap-1 px-2 py-1">
        <NavLink to="/" end className={item}>
          <Map aria-hidden className="size-6" />
          {t("nav.map")}
        </NavLink>
        <NavLink to="/signaler" className="flex flex-1 items-center justify-center" aria-label={t("home.report")}>
          {({ isActive }) => (
            <span
              className={`-mt-6 inline-flex size-16 flex-col items-center justify-center rounded-full border-4 border-white shadow-lg ${
                isActive ? "bg-forest-dark" : "bg-forest"
              } text-white`}
            >
              <Plus aria-hidden className="size-7" />
              <span className="sr-only">{t("nav.report")}</span>
            </span>
          )}
        </NavLink>
        <NavLink to="/mes-actions" className={item}>
          <HandHeart aria-hidden className="size-6" />
          {t("nav.actions")}
        </NavLink>
        <NavLink to="/plus" className={item}>
          <Menu aria-hidden className="size-6" />
          {t("nav.more")}
        </NavLink>
      </div>
    </nav>
  );
}
