// Procédure de retrait accessible sans compte (traduite dans les six langues).
import { Flag, HandHeart, Mail } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Card, Page, PageHeader } from "../../components/ui.tsx";
import { config } from "../../lib/config.ts";

export default function RemovalPage() {
  const { t } = useTranslation();
  return (
    <>
      <PageHeader title={t("legal.removalTitle")} />
      <Page className="space-y-3">
        <p className="text-muted">{t("legal.removalIntro")}</p>
        <Card className="flex gap-3">
          <Flag aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
          <p>{t("legal.removalConcerned")}</p>
        </Card>
        <Card className="flex gap-3">
          <HandHeart aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
          <p>
            {t("legal.removalAuthor")}{" "}
            <Link to="/mes-actions" className="font-semibold text-forest underline">{t("nav.actions")}</Link>
          </p>
        </Card>
        <Card className="flex gap-3">
          <Mail aria-hidden className="mt-1 size-5 shrink-0 text-forest" />
          <p>
            {t("legal.removalContact")}{" "}
            {config.contactEmail && <a className="font-semibold text-forest underline" href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>}
          </p>
        </Card>
      </Page>
    </>
  );
}
