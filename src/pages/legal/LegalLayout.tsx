import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Notice, Page, PageHeader } from "../../components/ui.tsx";

export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <PageHeader title={title} />
      <Page className="space-y-4">
        {!i18n.language.startsWith("fr") && <Notice>{t("legal.frenchOnly")}</Notice>}
        <article lang="fr" dir="ltr" className="prose-adp space-y-4 rounded-[var(--radius-card)] bg-white p-5 leading-relaxed shadow-[var(--shadow-soft)] [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-bold [&_li]:ms-5 [&_li]:list-disc [&_mark]:rounded [&_mark]:bg-amber-light [&_mark]:px-1">
          {children}
        </article>
      </Page>
    </>
  );
}

export function Todo({ children }: { children: ReactNode }) {
  return <mark>[À COMPLÉTER : {children}]</mark>;
}
