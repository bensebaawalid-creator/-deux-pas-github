import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Page, PageHeader } from "../components/ui.tsx";

export default function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("notFound.title")} />
      <Page>
        <Link to="/" className="inline-flex min-h-12 items-center rounded-2xl bg-forest px-5 font-semibold text-white">{t("notFound.back")}</Link>
      </Page>
    </>
  );
}
