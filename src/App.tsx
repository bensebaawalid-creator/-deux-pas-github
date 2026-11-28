import { lazy, Suspense, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { BottomNav } from "./components/BottomNav.tsx";
import { Spinner } from "./components/ui.tsx";
import { config } from "./lib/config.ts";
import { HomePage } from "./pages/HomePage.tsx";
import { AppStateProvider } from "./state/AppState.tsx";

// Pages secondaires chargées à la demande (premier affichage rapide en 4G).
const NeedPage = lazy(() => import("./pages/NeedPage.tsx"));
const ReportPage = lazy(() => import("./pages/ReportPage.tsx"));
const ActionsPage = lazy(() => import("./pages/ActionsPage.tsx"));
const StatsPage = lazy(() => import("./pages/StatsPage.tsx"));
const EmergencyPage = lazy(() => import("./pages/EmergencyPage.tsx"));
const SettingsPage = lazy(() => import("./pages/SettingsPage.tsx"));
const MorePage = lazy(() => import("./pages/MorePage.tsx"));
const AssociationPage = lazy(() => import("./pages/AssociationPage.tsx"));
const AdminPage = lazy(() => import("./pages/admin/AdminPage.tsx"));
const PrivacyPage = lazy(() => import("./pages/legal/PrivacyPage.tsx"));
const LegalNoticePage = lazy(() => import("./pages/legal/LegalNoticePage.tsx"));
const RemovalPage = lazy(() => import("./pages/legal/RemovalPage.tsx"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage.tsx"));

function Layout({ children, nav = true }: { children: ReactNode; nav?: boolean }) {
  const { t } = useTranslation();
  return (
    <>
      <a href="#main" className="sr-only-focusable fixed start-3 top-3 z-[2000] rounded-xl bg-white px-4 py-3 font-semibold text-forest shadow">
        {t("app.skip")}
      </a>
      <main id="main" tabIndex={-1} className="outline-none">
        <Suspense fallback={<div className="grid min-h-[50dvh] place-items-center"><Spinner label={t("app.loading")} /></div>}>
          {children}
        </Suspense>
      </main>
      {nav && <BottomNav />}
    </>
  );
}

export function App() {
  return (
    <AppStateProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout><HomePage /></Layout>} />
          <Route path="/b/:reportId" element={<Layout><NeedPage /></Layout>} />
          <Route path="/signaler" element={<Layout><ReportPage /></Layout>} />
          <Route path="/mes-actions" element={<Layout><ActionsPage /></Layout>} />
          <Route path="/statistiques" element={<Layout><StatsPage /></Layout>} />
          <Route path="/urgences" element={<Layout><EmergencyPage /></Layout>} />
          <Route path="/parametres" element={<Layout><SettingsPage /></Layout>} />
          <Route path="/plus" element={<Layout><MorePage /></Layout>} />
          <Route path="/association" element={<Layout><AssociationPage /></Layout>} />
          <Route path="/confidentialite" element={<Layout><PrivacyPage /></Layout>} />
          <Route path="/mentions-legales" element={<Layout><LegalNoticePage /></Layout>} />
          <Route path="/retrait" element={<Layout><RemovalPage /></Layout>} />
          <Route path={`${config.adminPath}/*`} element={<Layout nav={false}><AdminPage /></Layout>} />
          <Route path="*" element={<Layout><NotFoundPage /></Layout>} />
        </Routes>
      </BrowserRouter>
    </AppStateProvider>
  );
}
